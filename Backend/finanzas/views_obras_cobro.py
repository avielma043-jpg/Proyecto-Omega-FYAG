"""Prepara el registro de venta de una obra finalizada; NO emite documentos SII.

Se deriva el estado 'pendiente de facturación' de las obras finalizadas sin
DocumentoVenta vigente. No se crea una deuda ni pago automáticamente.
"""
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from obras.models import Obra, Presupuesto
from .models import DocumentoVenta
from .permissions import CanManageFinanzas
from .serializers import DocumentoVentaSerializer
from .views import _auditar
from core.models import LogAuditoria


class RegistroObraSerializer(serializers.Serializer):
    id_obra = serializers.IntegerField(min_value=1)
    numero_referencia = serializers.CharField(min_length=3, max_length=60)
    tipo_documento = serializers.ChoiceField(choices=DocumentoVenta.TIPOS, default='Otro')
    fecha_emision = serializers.DateField(default=timezone.localdate)
    fecha_vencimiento = serializers.DateField()
    monto_total = serializers.IntegerField(min_value=1)


class ObrasPendientesCobroAPIView(APIView):
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    def get(self, request):
        qs = (Obra.objects.filter(estado=Obra.ESTADO_FINALIZADA)
              .select_related('id_cliente', 'id_presupuesto')
              .prefetch_related('documentos_venta')
              .order_by('-id')[:250])
        items = []
        for obra in qs:
            vigente = next((d for d in obra.documentos_venta.all() if d.estado == DocumentoVenta.VIGENTE), None)
            presupuesto = obra.id_presupuesto
            monto = int(presupuesto.monto_total) if presupuesto else 0
            aprobado = bool(presupuesto and presupuesto.estado == Presupuesto.ESTADO_APROBADO and monto > 0)
            if vigente:
                situacion = 'Registrada'
            elif aprobado:
                situacion = 'Pendiente de facturación'
            else:
                situacion = 'Revisar presupuesto'
            items.append({
                'id_obra': obra.pk,
                'cliente': obra.id_cliente.razon_social,
                'id_cliente': obra.id_cliente_id,
                'tipo_servicio': obra.tipo_servicio,
                'id_presupuesto': obra.id_presupuesto_id,
                'presupuesto_aprobado': aprobado,
                'monto_presupuesto': monto,
                'situacion': situacion,
                'id_documento': vigente.pk if vigente else None,
                'referencia_documento': vigente.numero_referencia if vigente else None,
            })
        items.sort(key=lambda x: (x['situacion'] != 'Pendiente de facturación', -x['id_obra']))
        return Response({'results': items, 'count': len(items), 'limite': 250})


class RegistrarVentaDesdeObraAPIView(APIView):
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    @transaction.atomic
    def post(self, request):
        entrada = RegistroObraSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        try:
            # Bloqueo únicamente de Obra (no relaciones nullable con select_related).
            obra = Obra.objects.select_for_update().get(pk=datos['id_obra'])
        except Obra.DoesNotExist:
            raise ValidationError({'id_obra': 'La obra indicada no existe.'})

        # El bloqueo por obra protege contra dos usuarios creando la misma venta.
        existente = DocumentoVenta.objects.filter(
            id_obra_id=obra.pk, estado=DocumentoVenta.VIGENTE
        ).order_by('id').first()
        if existente:
            return Response({
                'mensaje': 'Esta obra ya tiene un documento de venta vigente. No se creó otro.',
                'ya_existia': True,
                'documento': DocumentoVentaSerializer(existente).data,
            }, status=status.HTTP_200_OK)

        if obra.estado != Obra.ESTADO_FINALIZADA:
            raise ValidationError({'id_obra': 'Solo puedes preparar el cobro de una obra finalizada.'})
        if not obra.id_presupuesto_id:
            raise ValidationError({'id_presupuesto': 'Esta obra no tiene presupuesto vinculado.'})
        presupuesto = Presupuesto.objects.get(pk=obra.id_presupuesto_id)
        if presupuesto.id_cliente_id != obra.id_cliente_id:
            raise ValidationError({'id_presupuesto': 'El presupuesto no corresponde al cliente de la obra.'})
        if presupuesto.estado != Presupuesto.ESTADO_APROBADO or presupuesto.monto_total <= 0:
            raise ValidationError({'id_presupuesto': 'Necesitas un presupuesto aprobado con monto mayor a cero.'})
        if datos['fecha_vencimiento'] < datos['fecha_emision']:
            raise ValidationError({'fecha_vencimiento': 'El vencimiento no puede ser anterior a la emisión.'})

        payload = {
            'id_cliente': obra.id_cliente_id,
            'id_obra': obra.id,
            'numero_referencia': datos['numero_referencia'].strip().upper(),
            'tipo_documento': datos['tipo_documento'],
            'concepto': f'Servicio de obra #{obra.pk}: {obra.tipo_servicio}'[:240],
            'fecha_emision': datos['fecha_emision'],
            'fecha_vencimiento': datos['fecha_vencimiento'],
            'monto_total': datos['monto_total'],
        }
        serializer = DocumentoVentaSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        doc = serializer.save(creado_por=request.user)
        _auditar(request.user, 'finanzas_documento_venta', LogAuditoria.OP_INSERT,
                 {'id': doc.pk, 'obra': obra.pk, 'referencia': doc.numero_referencia,
                  'monto_total': doc.monto_total, 'origen': 'obra_finalizada'})
        return Response({
            'mensaje': 'Documento de venta registrado. El pago sigue pendiente.',
            'ya_existia': False,
            'documento': DocumentoVentaSerializer(doc).data,
        }, status=status.HTTP_201_CREATED)
