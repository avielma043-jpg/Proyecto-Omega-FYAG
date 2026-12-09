"""Integración incremental del Cotizador Inteligente con el ERP Omega actual.

No modifica el flujo de aprobación ni crea cuentas por cobrar: ambos sistemas
financieros se reconcilian en una fase posterior.
"""
from decimal import Decimal, ROUND_HALF_EVEN
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import LogAuditoria
from logistica.models import Articulo
from .models import Presupuesto, DetallePresupuesto, Obra
from .permissions import CanAccessFinanzasObra

IVA = Decimal('0.19')


def redondear_clp(valor):
    return int(Decimal(valor).quantize(Decimal('1'), rounding=ROUND_HALF_EVEN))


def actualiza_costo(presupuesto):
    total = sum(redondear_clp(d.cantidad * Decimal(d.costo_unitario_estimado))
                for d in presupuesto.detalles.all())
    if presupuesto.costo_teorico_total != total:
        presupuesto.costo_teorico_total = total
        presupuesto.save(update_fields=['costo_teorico_total'])
    return total


def analisis(presupuesto, margen_objetivo=None, imprevistos=None):
    detalles = list(presupuesto.detalles.select_related('articulo').all())
    costo = sum(redondear_clp(x.cantidad * Decimal(x.costo_unitario_estimado)) for x in detalles)
    # Compatibilidad con presupuestos antiguos, que solo guardaban monto_total bruto.
    neto = presupuesto.precio_venta_neto or redondear_clp(Decimal(presupuesto.monto_total) / Decimal('1.19'))
    iva = presupuesto.iva_estimado or (presupuesto.monto_total - neto)
    utilidad = neto - costo
    porcentaje = round(Decimal(utilidad) / Decimal(neto) * 100, 2) if neto > 0 else (Decimal('-100') if costo else Decimal('0'))
    nivel = 'ROJO' if porcentaje < 15 else ('AMARILLO' if porcentaje < 25 else 'VERDE')
    objetivo = margen_objetivo if margen_objetivo is not None else presupuesto.margen_objetivo_porcentaje
    extra = imprevistos if imprevistos is not None else presupuesto.factor_imprevistos_porcentaje
    sugerido = redondear_clp(Decimal(costo) * (Decimal('1') + extra / 100) / (Decimal('1') - objetivo / 100))
    iva_sugerido = redondear_clp(Decimal(sugerido) * IVA)
    return {
        'costo_teorico_total': costo,
        'precio_venta_neto': neto,
        'iva_estimado': iva,
        'monto_total_bruto': presupuesto.monto_total,
        'utilidad_teorica_neta': utilidad,
        'margen_real_porcentaje': float(porcentaje),
        'nivel_alerta': nivel,
        'sugerencia': {
            'margen_objetivo_porcentaje': float(objetivo),
            'factor_imprevistos_porcentaje': float(extra),
            'precio_neto_sugerido': sugerido,
            'iva_sugerido': iva_sugerido,
            'precio_bruto_sugerido': sugerido + iva_sugerido,
        },
    }


def salida(presupuesto):
    return {
        'id': presupuesto.pk,
        'id_cliente': presupuesto.id_cliente_id,
        'estado': presupuesto.estado,
        'costo_teorico_total': presupuesto.costo_teorico_total,
        'precio_venta_neto': presupuesto.precio_venta_neto or redondear_clp(Decimal(presupuesto.monto_total) / Decimal('1.19')),
        'iva_estimado': presupuesto.iva_estimado or (presupuesto.monto_total - redondear_clp(Decimal(presupuesto.monto_total) / Decimal('1.19'))),
        'monto_total': presupuesto.monto_total,
        'margen_objetivo_porcentaje': presupuesto.margen_objetivo_porcentaje,
        'factor_imprevistos_porcentaje': presupuesto.factor_imprevistos_porcentaje,
        'detalles': [{
            'id': d.pk, 'tipo_item': d.tipo_item,
            'articulo': d.articulo_id,
            'articulo_nombre': d.articulo.nombre if d.articulo else '',
            'descripcion': d.descripcion,
            'cantidad': d.cantidad,
            'costo_unitario_estimado': d.costo_unitario_estimado,
            'subtotal_costo': redondear_clp(d.cantidad * Decimal(d.costo_unitario_estimado)),
        } for d in presupuesto.detalles.select_related('articulo').all()],
        'analisis_teorico': analisis(presupuesto),
    }


def validar_editable(presupuesto):
    if presupuesto.estado != Presupuesto.ESTADO_PENDIENTE:
        raise ValidationError({'estado': 'Solo se pueden editar presupuestos Pendientes.'})
    if Obra.objects.filter(id_presupuesto=presupuesto).exists():
        raise ValidationError({'obra': 'Este presupuesto ya está vinculado a una obra: no cambies los importes.'})


class DetalleEntrada(serializers.Serializer):
    tipo_item = serializers.ChoiceField(choices=['MATERIAL', 'MANO_OBRA', 'GASTO_DIRECTO'])
    articulo = serializers.PrimaryKeyRelatedField(queryset=Articulo.objects.all(), required=False, allow_null=True)
    descripcion = serializers.CharField(max_length=255, required=False, allow_blank=True)
    cantidad = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal('0.01'))
    costo_unitario_estimado = serializers.IntegerField(min_value=0, required=False, default=0)

    def validate(self, data):
        if data['tipo_item'] == 'MATERIAL':
            if not data.get('articulo'):
                raise serializers.ValidationError({'articulo': 'Selecciona un artículo de bodega.'})
            if not data['costo_unitario_estimado']:
                data['costo_unitario_estimado'] = data['articulo'].ultimo_costo or 0
            data['descripcion'] = (data.get('descripcion') or data['articulo'].nombre).strip()
        else:
            data['articulo'] = None
            if not (data.get('descripcion') or '').strip():
                raise serializers.ValidationError({'descripcion': 'Escribe una descripción.'})
        return data


class PrecioEntrada(serializers.Serializer):
    margen_objetivo = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal('0'), max_value=Decimal('94.99'), required=False)
    imprevistos = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=Decimal('0'), max_value=Decimal('100'), required=False)
    aplicar = serializers.BooleanField(default=False)


class CotizadorDetalleAPIView(APIView):
    permission_classes = [CanAccessFinanzasObra]

    def get(self, request, pk):
        presupuesto = get_object_or_404(Presupuesto.objects.prefetch_related('detalles__articulo'), pk=pk)
        return Response(salida(presupuesto))


class PartidasAPIView(APIView):
    permission_classes = [CanAccessFinanzasObra]

    def get(self, request, pk):
        presupuesto = get_object_or_404(Presupuesto, pk=pk)
        return Response(salida(presupuesto)['detalles'])

    @transaction.atomic
    def post(self, request, pk):
        presupuesto = get_object_or_404(Presupuesto.objects.select_for_update(), pk=pk)
        validar_editable(presupuesto)
        serializer = DetalleEntrada(data=request.data)
        serializer.is_valid(raise_exception=True)
        detalle = DetallePresupuesto.objects.create(presupuesto=presupuesto, **serializer.validated_data)
        actualiza_costo(presupuesto)
        LogAuditoria.objects.create(usuario=request.user, tabla_afectada='obras_detalle_presupuesto',
            tipo_operacion=LogAuditoria.OP_INSERT, valor_anterior=None,
            valor_nuevo={'id_detalle': detalle.pk, 'id_presupuesto': pk})
        return Response(salida(presupuesto), status=status.HTTP_201_CREATED)


class BorrarPartidaAPIView(APIView):
    permission_classes = [CanAccessFinanzasObra]

    @transaction.atomic
    def delete(self, request, pk):
        detalle = get_object_or_404(DetallePresupuesto.objects.select_related('presupuesto'), pk=pk)
        presupuesto = get_object_or_404(Presupuesto.objects.select_for_update(), pk=detalle.presupuesto_id)
        validar_editable(presupuesto)
        detalle.delete()
        actualiza_costo(presupuesto)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SugerirPrecioAPIView(APIView):
    permission_classes = [CanAccessFinanzasObra]

    @transaction.atomic
    def post(self, request, pk):
        serializer = PrecioEntrada(data=request.data)
        serializer.is_valid(raise_exception=True)
        datos = serializer.validated_data
        presupuesto = get_object_or_404(Presupuesto.objects.select_for_update(), pk=pk)
        if datos['aplicar']:
            validar_editable(presupuesto)
            if not presupuesto.detalles.exists():
                raise ValidationError({'detalles': 'Agrega una partida antes de aplicar el precio.'})
        margen = datos.get('margen_objetivo', presupuesto.margen_objetivo_porcentaje)
        extra = datos.get('imprevistos', presupuesto.factor_imprevistos_porcentaje)
        resultado = analisis(presupuesto, margen, extra)
        if datos['aplicar']:
            presupuesto.costo_teorico_total = resultado['costo_teorico_total']
            presupuesto.margen_objetivo_porcentaje = margen
            presupuesto.factor_imprevistos_porcentaje = extra
            presupuesto.precio_venta_neto = resultado['sugerencia']['precio_neto_sugerido']
            presupuesto.iva_estimado = resultado['sugerencia']['iva_sugerido']
            presupuesto.monto_total = resultado['sugerencia']['precio_bruto_sugerido']
            presupuesto.save(update_fields=['costo_teorico_total', 'margen_objetivo_porcentaje',
                'factor_imprevistos_porcentaje', 'precio_venta_neto', 'iva_estimado', 'monto_total'])
            LogAuditoria.objects.create(usuario=request.user, tabla_afectada='obras_presupuesto',
                tipo_operacion=LogAuditoria.OP_UPDATE,
                valor_anterior={'accion': 'cotizador_precio_sugerido'},
                valor_nuevo={'id_presupuesto': presupuesto.pk, 'precio_venta_neto': presupuesto.precio_venta_neto,
                             'monto_total': presupuesto.monto_total})
            resultado = analisis(presupuesto)
        return Response(resultado)
