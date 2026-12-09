"""Alertas de vencimiento: lectura sobre cuentas existentes; NO registra deudas ni pagos.

- Cuentas por cobrar: finanzas.DocumentoVenta y finanzas.PagoCliente.
- Cuentas por pagar: compras.DocumentoCompra y compras.PagoCompra.
- No presupone que una obra genere una cuenta ni usa CuentaObra/PagoObra.
"""
from datetime import timedelta

from django.db.models import BigIntegerField, Count, ExpressionWrapper, F, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from compras.models import DocumentoCompra
from finanzas.models import DocumentoVenta
from finanzas.permissions import CanManageFinanzas


LIMITE_ITEMS = 150  # Se conserva un resumen global aun si el listado se recorta.


def _saldo_expr(campo):
    return ExpressionWrapper(F(campo) - F('abonado'), output_field=BigIntegerField())


def _cuentas_cobrar():
    return (DocumentoVenta.objects
        .filter(estado=DocumentoVenta.VIGENTE)
        .select_related('id_cliente')
        .annotate(abonado=Coalesce(Sum('pagos__monto'), Value(0), output_field=BigIntegerField()))
        .annotate(saldo=_saldo_expr('monto_total'))
        .filter(saldo__gt=0))


def _cuentas_pagar():
    return (DocumentoCompra.objects
        .filter(tipo_documento__in=[DocumentoCompra.TIPO_FACTURA, DocumentoCompra.TIPO_BOLETA])
        .select_related('id_proveedor')
        .annotate(abonado=Coalesce(
            Sum('pagos__monto', filter=Q(pagos__estado='ACTIVO')),
            Value(0), output_field=BigIntegerField()))
        .annotate(saldo=_saldo_expr('total_final'))
        .filter(saldo__gt=0))


def _totales(queryset, hoy):
    """La estadística incluye todas las filas, no solo las 150 que se devuelven."""
    datos = queryset.aggregate(
        saldo_total=Coalesce(Sum('saldo'), Value(0), output_field=BigIntegerField()),
        cantidad=Count('pk'),
        vencidos=Count('pk', filter=Q(fecha_vencimiento__lt=hoy)),
        hoy=Count('pk', filter=Q(fecha_vencimiento=hoy)),
        proximos=Count('pk', filter=Q(fecha_vencimiento__gt=hoy)),
    )
    return {nombre: int(valor or 0) for nombre, valor in datos.items()}


def _listado(queryset, hoy, clase):
    stats = _totales(queryset, hoy)
    docs = queryset.order_by('fecha_vencimiento', 'id')[:LIMITE_ITEMS]
    items = []
    for doc in docs:
        dias = (doc.fecha_vencimiento - hoy).days
        if clase == 'COBRAR':
            referencia = doc.numero_referencia
            contraparte = doc.id_cliente.razon_social
            monto = doc.monto_total
            obra_id = doc.id_obra_id
        else:
            referencia = doc.folio
            contraparte = doc.id_proveedor.razon_social
            monto = doc.total_final
            obra_id = None
        items.append({
            'tipo': clase,
            'documento_id': doc.pk,
            'referencia': referencia,
            'contraparte': contraparte,
            'obra_id': obra_id,
            'monto_total': int(monto),
            'pagado': int(doc.abonado),
            'saldo_pendiente': int(doc.saldo),
            'fecha_vencimiento': doc.fecha_vencimiento.isoformat(),
            'dias_restantes': dias,
            'situacion': 'VENCIDO' if dias < 0 else ('HOY' if dias == 0 else 'PROXIMO'),
        })
    return {**stats, 'mostrando': len(items), 'limite': LIMITE_ITEMS,
            'truncado': stats['cantidad'] > len(items), 'items': items}


class AlertasVencimientoAPIView(APIView):
    """GET /api/finanzas/alertas-vencimientos/?dias=14 (0..90).

    Solo perfiles financieros autorizados. Se excluyen documentos pagados,
    anulados y notas de crédito/guías (no son cuentas por pagar aquí).
    """
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    def get(self, request):
        valor = request.query_params.get('dias', '14')
        if not str(valor).isdigit() or int(valor) > 90:
            return Response({'dias': 'Indica un número entero entre 0 y 90.'}, status=400)
        dias = int(valor)
        hoy = timezone.localdate()
        limite = hoy + timedelta(days=dias)

        cobrar = _cuentas_cobrar().filter(fecha_vencimiento__lte=limite)
        pagar_base = _cuentas_pagar()
        pagar = pagar_base.filter(fecha_vencimiento__lte=limite)
        sin_vencimiento = pagar_base.filter(fecha_vencimiento__isnull=True)
        sin_fecha_stats = sin_vencimiento.aggregate(
            cantidad=Count('pk'),
            saldo_total=Coalesce(Sum('saldo'), Value(0), output_field=BigIntegerField()),
        )

        return Response({
            'fecha_consulta': hoy.isoformat(),
            'hasta': limite.isoformat(),
            'dias_anticipacion': dias,
            'cobrar': _listado(cobrar, hoy, 'COBRAR'),
            'pagar': _listado(pagar, hoy, 'PAGAR'),
            'compras_sin_vencimiento': {
                'cantidad': int(sin_fecha_stats['cantidad'] or 0),
                'saldo_total': int(sin_fecha_stats['saldo_total'] or 0),
            },
            'alcance': 'Alertas informativas basadas en documentos internos; no emiten documentos del SII ni realizan cobros.',
        })
