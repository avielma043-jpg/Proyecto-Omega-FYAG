"""Cuentas por pagar: sin duplicar cobros de obras ni modificar Cardex."""
from io import BytesIO
from uuid import UUID

from django.db import transaction
from django.db.models import Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import LogAuditoria, Rol
from core.permissions import _tiene_rol
from .models import DocumentoCompra, PagoCompra


class PermisoPagosCompra(BasePermission):
    message = 'Solo Administración y Administrador General pueden registrar o anular pagos.'

    def has_permission(self, request, view):
        if request.method in ('GET', 'HEAD', 'OPTIONS'):
            return _tiene_rol(request, [Rol.ADMIN_GENERAL, Rol.ADMINISTRACION, Rol.BODEGA])
        return _tiene_rol(request, [Rol.ADMIN_GENERAL, Rol.ADMINISTRACION])


class RegistrarPagoSerializer(serializers.Serializer):
    client_uuid = serializers.UUIDField(required=True)
    tipo_pago = serializers.ChoiceField(choices=['ABONO', 'PAGO_TOTAL'])
    monto = serializers.IntegerField(min_value=1)
    fecha_pago = serializers.DateField()
    medio_pago = serializers.ChoiceField(choices=['TRANSFERENCIA', 'EFECTIVO', 'CHEQUE', 'TARJETA'])
    referencia_comprobante = serializers.CharField(required=False, allow_blank=True, max_length=100, default='')


class AnularPagoSerializer(serializers.Serializer):
    motivo_anulacion = serializers.CharField(min_length=5, max_length=500, trim_whitespace=True)


class VencimientoSerializer(serializers.Serializer):
    fecha_vencimiento = serializers.DateField(required=True, allow_null=True)


def _total_pagado(documento):
    return documento.pagos.filter(estado='ACTIVO').aggregate(m=Sum('monto'))['m'] or 0


def _resumen(documento):
    pagado = _total_pagado(documento)
    saldo = max(0, documento.total_final - pagado)
    return {
        'documento_id': documento.id,
        'folio': documento.folio,
        'tipo_documento': documento.tipo_documento,
        'total_final': documento.total_final,
        'total_pagado': pagado,
        'saldo_pendiente': saldo,
        'estado_pago': 'PAGADA' if documento.total_final > 0 and saldo == 0 else ('ABONADA' if pagado else 'PENDIENTE'),
        'fecha_vencimiento': documento.fecha_vencimiento.isoformat() if documento.fecha_vencimiento else None,
        'esta_vencido': bool(documento.fecha_vencimiento and documento.fecha_vencimiento < timezone.localdate() and saldo > 0),
    }


def _actualizar_estado(documento):
    resumen = _resumen(documento)
    if documento.estado_pago != resumen['estado_pago']:
        documento.estado_pago = resumen['estado_pago']
        documento.save(update_fields=['estado_pago'])
    return resumen


def _pago_dict(pago):
    return {
        'id': pago.id, 'documento': pago.documento_id,
        'client_uuid': str(pago.client_uuid), 'tipo_pago': pago.tipo_pago,
        'monto': pago.monto, 'fecha_pago': pago.fecha_pago.isoformat(),
        'medio_pago': pago.medio_pago, 'referencia_comprobante': pago.referencia_comprobante,
        'estado': pago.estado, 'motivo_anulacion': pago.motivo_anulacion,
        'registrado_por': pago.registrado_por_id, 'creado_en': pago.creado_en.isoformat(),
    }


class PagosDocumentoCompraAPIView(APIView):
    permission_classes = [PermisoPagosCompra]

    def get(self, request, documento_id):
        documento = get_object_or_404(DocumentoCompra, pk=documento_id)
        resumen = _resumen(documento)
        pagos = documento.pagos.all().select_related('registrado_por')[:250]
        return Response({**resumen, 'pagos': [_pago_dict(p) for p in pagos]})

    @transaction.atomic
    def post(self, request, documento_id):
        serializer = RegistrarPagoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        documento = get_object_or_404(DocumentoCompra.objects.select_for_update(), pk=documento_id)
        uid = data['client_uuid']

        # Control de reintentos. Si la red falla, repetir exactamente la petición devuelve el mismo pago.
        anterior = PagoCompra.objects.filter(client_uuid=uid).first()
        if anterior:
            coincide = (
                anterior.documento_id == documento_id
                and anterior.monto == data['monto']
                and anterior.tipo_pago == data['tipo_pago']
                and anterior.fecha_pago == data['fecha_pago']
                and anterior.medio_pago == data['medio_pago']
                and anterior.referencia_comprobante == data['referencia_comprobante']
            )
            if not coincide:
                return Response({'client_uuid':'La referencia de reintento ya se utilizó en otro pago.'}, status=400)
            return Response({'pago': _pago_dict(anterior), **_resumen(documento), 'reintento':True}, status=200)

        if documento.tipo_documento not in (DocumentoCompra.TIPO_FACTURA, DocumentoCompra.TIPO_BOLETA):
            return Response({'tipo_documento':'Solo se registran pagos de facturas o boletas.'}, status=400)
        resumen = _resumen(documento)
        if resumen['saldo_pendiente'] <= 0:
            return Response({'monto':'El documento ya no tiene saldo pendiente.'}, status=400)
        if data['monto'] > resumen['saldo_pendiente']:
            return Response({'monto':f"El pago supera el saldo pendiente de ${resumen['saldo_pendiente']}."}, status=400)
        if data['tipo_pago'] == 'PAGO_TOTAL' and data['monto'] != resumen['saldo_pendiente']:
            return Response({'monto':'Pago total debe coincidir exactamente con el saldo pendiente.'}, status=400)

        pago = PagoCompra.objects.create(documento=documento, registrado_por=request.user, **data)
        nuevo = _actualizar_estado(documento)
        LogAuditoria.objects.create(
            usuario=request.user, tabla_afectada='compras_pago', tipo_operacion=LogAuditoria.OP_INSERT,
            valor_anterior=None, valor_nuevo={
                'pago_id': pago.id, 'documento_id': documento_id, 'monto': pago.monto,
                'tipo_pago': pago.tipo_pago, 'saldo_resultante': nuevo['saldo_pendiente'],
            },
        )
        return Response({'pago':_pago_dict(pago), **nuevo, 'reintento':False}, status=status.HTTP_201_CREATED)


class AnularPagoCompraAPIView(APIView):
    permission_classes = [PermisoPagosCompra]

    @transaction.atomic
    def post(self, request, pago_id):
        serializer = AnularPagoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Siempre bloquear documento primero: mismo orden que el registro de pagos.
        referencia = get_object_or_404(PagoCompra, pk=pago_id)
        documento = get_object_or_404(DocumentoCompra.objects.select_for_update(), pk=referencia.documento_id)
        pago = get_object_or_404(PagoCompra.objects.select_for_update(), pk=pago_id)
        if pago.estado == 'ANULADO':
            return Response({'estado':'El pago ya fue anulado.'}, status=400)
        pago.estado = 'ANULADO'
        pago.motivo_anulacion = serializer.validated_data['motivo_anulacion']
        pago.save(update_fields=['estado','motivo_anulacion'])
        nuevo = _actualizar_estado(documento)
        LogAuditoria.objects.create(
            usuario=request.user, tabla_afectada='compras_pago', tipo_operacion=LogAuditoria.OP_REVERSA,
            valor_anterior={'pago_id':pago.id,'estado':'ACTIVO','monto':pago.monto},
            valor_nuevo={'pago_id':pago.id,'estado':'ANULADO','motivo':pago.motivo_anulacion,'saldo_resultante':nuevo['saldo_pendiente']},
        )
        return Response({'detail':'Pago anulado sin eliminar el registro.', **nuevo})


class VencimientoCompraAPIView(APIView):
    permission_classes = [PermisoPagosCompra]

    @transaction.atomic
    def patch(self, request, documento_id):
        serializer = VencimientoSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doc = get_object_or_404(DocumentoCompra.objects.select_for_update(), pk=documento_id)
        anterior = doc.fecha_vencimiento.isoformat() if doc.fecha_vencimiento else None
        doc.fecha_vencimiento = serializer.validated_data['fecha_vencimiento']
        doc.save(update_fields=['fecha_vencimiento'])
        nuevo = _resumen(doc)
        LogAuditoria.objects.create(
            usuario=request.user, tabla_afectada='compras_documento', tipo_operacion=LogAuditoria.OP_UPDATE,
            valor_anterior={'documento_id':doc.id,'fecha_vencimiento':anterior},
            valor_nuevo={'documento_id':doc.id,'fecha_vencimiento':nuevo['fecha_vencimiento']},
        )
        return Response(nuevo)


class ComprobantePagoCompraAPIView(APIView):
    permission_classes = [PermisoPagosCompra]

    def get(self, request, pago_id):
        pago = get_object_or_404(PagoCompra.objects.select_related('documento','documento__id_proveedor','registrado_por'), pk=pago_id)
        # Documento interno: no contiene información fiscal emitida por el SII.
        from reportlab.pdfgen import canvas
        buff = BytesIO()
        pdf = canvas.Canvas(buff)
        pdf.setTitle(f'Recibo interno Omega - Pago {pago.id}')
        pdf.setFont('Helvetica-Bold', 16)
        pdf.drawString(50, 780, 'OMEGA FYAG - CONSTANCIA INTERNA DE PAGO')
        pdf.setFont('Helvetica', 10)
        rows = [
            'Este documento NO es factura ni comprobante bancario.',
            f'Pago #{pago.id} - Estado: {pago.estado}',
            f'Proveedor: {pago.documento.id_proveedor.razon_social[:80]}',
            f'Documento de compra #{pago.documento_id} - Folio: {pago.documento.folio[:50]}',
            f'Tipo: {pago.tipo_pago} - Medio: {pago.medio_pago}',
            f'Monto: $ {pago.monto:,} CLP'.replace(',', '.'),
            f'Fecha de pago: {pago.fecha_pago.isoformat()}',
            f'Referencia: {pago.referencia_comprobante[:90] or "Sin referencia"}',
            f'Operador: {pago.registrado_por.username[:50]}',
        ]
        if pago.estado == 'ANULADO':
            rows.append(f'ANULADO - Motivo: {pago.motivo_anulacion[:95]}')
        for idx, line in enumerate(rows):
            pdf.drawString(50, 738 - idx * 26, line)
        pdf.showPage()
        pdf.save()
        response = HttpResponse(buff.getvalue(), content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="omega_pago_compra_{pago.id}.pdf"'
        response['Cache-Control'] = 'no-store'
        return response
