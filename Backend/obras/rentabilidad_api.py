"""Rentabilidad de obras + rendición de gastos.

Compatibilidad FYAG: lee cobros de finanzas.DocumentoVenta/PagoCliente.
NO crea CuentaObra, PagoObra, ventas ni aplica impuestos/cargos nuevos.
"""
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import LogAuditoria, Rol
from core.permissions import IsAdminOAdministracion
from finanzas.models import DocumentoVenta
from logistica.models import Cardex
from .cotizador_api import redondear_clp
from .models import GastoObra, Obra
from .permissions import CanAccessFinanzasObra, CanManageTerreno


class GastoEntrada(serializers.Serializer):
    categoria = serializers.ChoiceField(choices=[c[0] for c in GastoObra.CATEGORIAS])
    descripcion = serializers.CharField(min_length=3, max_length=255, trim_whitespace=True)
    monto = serializers.IntegerField(min_value=1)
    fecha_gasto = serializers.DateField()
    numero_documento = serializers.CharField(required=False, allow_blank=True, max_length=50)
    ruta_comprobante = serializers.URLField(required=False, allow_blank=True, max_length=500)
    client_uuid = serializers.UUIDField(required=False, allow_null=True)


class ValidarGastoEntrada(serializers.Serializer):
    estado_aprobacion = serializers.ChoiceField(choices=[GastoObra.APROBADO, GastoObra.RECHAZADO])


def serializar_gasto(gasto):
    return {
        'id': gasto.pk,
        'obra': gasto.obra_id,
        'categoria': gasto.categoria,
        'descripcion': gasto.descripcion,
        'monto': gasto.monto,
        'fecha_gasto': str(gasto.fecha_gasto),
        'numero_documento': gasto.numero_documento or '',
        'ruta_comprobante': gasto.ruta_comprobante or '',
        'tiene_comprobante_archivo': bool(gasto.comprobante_archivo),
        'estado_aprobacion': gasto.estado_aprobacion,
        'registrado_por': gasto.registrado_por_id,
        'aprobado_por': gasto.aprobado_por_id,
        'client_uuid': str(gasto.client_uuid) if gasto.client_uuid else None,
    }


def resumen_obra(obra):
    """Separa costo teórico, ejecutado y cobranzas; nunca confunde IVA con utilidad.

    Cardex es append-only. Una reversa solo afecta materiales cuando revierte
    efectivamente un egreso o una devolución de ESTA obra.
    """
    presupuesto = obra.id_presupuesto
    cotizado = {'materiales': 0, 'mano_obra': 0, 'gastos_directos': 0}
    tiene_partidas = False
    ingreso_neto = None
    estimado_desde_bruto = False
    if presupuesto:
        for d in presupuesto.detalles.all():
            tiene_partidas = True
            subtotal = redondear_clp(d.cantidad * Decimal(d.costo_unitario_estimado))
            clave = {'MATERIAL': 'materiales', 'MANO_OBRA': 'mano_obra',
                     'GASTO_DIRECTO': 'gastos_directos'}.get(d.tipo_item)
            if clave:
                cotizado[clave] += subtotal
        if presupuesto.precio_venta_neto > 0:
            ingreso_neto = presupuesto.precio_venta_neto
        elif presupuesto.monto_total > 0:
            # Compatibilidad con presupuestos históricos de precio bruto únicamente.
            ingreso_neto = redondear_clp(Decimal(presupuesto.monto_total) / Decimal('1.19'))
            estimado_desde_bruto = True

    costo_materiales = 0
    reversas_sin_referencia = 0
    for mov in Cardex.objects.filter(id_obra=obra).select_related('id_movimiento_original'):
        subtotal = redondear_clp(mov.cantidad * Decimal(mov.precio_unitario))
        if mov.tipo_movimiento == Cardex.TIPO_EGRESO:
            costo_materiales += subtotal
        elif mov.tipo_movimiento == Cardex.TIPO_DEVOLUCION:
            costo_materiales -= subtotal
        elif mov.tipo_movimiento == Cardex.TIPO_REVERSA:
            original = mov.id_movimiento_original
            if original is None or original.id_obra_id != obra.id:
                reversas_sin_referencia += 1
                continue
            costo_revertido = redondear_clp(mov.cantidad * Decimal(original.precio_unitario))
            if original.tipo_movimiento == Cardex.TIPO_EGRESO:
                costo_materiales -= costo_revertido
            elif original.tipo_movimiento == Cardex.TIPO_DEVOLUCION:
                costo_materiales += costo_revertido

    material_negativo = costo_materiales < 0
    # No presentamos costos negativos como ganancia. Señalizamos inconsistencia.
    costo_materiales = max(costo_materiales, 0)
    costo_horas = sum(
        redondear_clp(h.cantidad_horas * Decimal(h.costo_hora))
        for h in obra.horas_trabajadas.all()
    )
    gastos = obra.gastos_directos.all()
    aprobados = gastos.filter(estado_aprobacion=GastoObra.APROBADO)
    pendientes = gastos.filter(estado_aprobacion=GastoObra.PENDIENTE)
    costo_gastos = aprobados.aggregate(s=Sum('monto'))['s'] or 0
    monto_pendientes = pendientes.aggregate(s=Sum('monto'))['s'] or 0
    cantidad_pendientes = pendientes.count()

    ejecutado = {'materiales': costo_materiales, 'mano_obra': costo_horas,
                 'gastos_directos': costo_gastos}
    costo_real = sum(ejecutado.values())
    costo_teorico = sum(cotizado.values())
    utilidad = ingreso_neto - costo_real if ingreso_neto is not None else None
    margen = float(round(Decimal(utilidad) / Decimal(ingreso_neto) * 100, 2)) if ingreso_neto and utilidad is not None else None
    consumo = float(round(Decimal(costo_real) / Decimal(costo_teorico) * 100, 2)) if costo_teorico > 0 else None

    # Fuente ÚNICA de cobranza: el módulo finanzas existente, solo lectura.
    documentos = list(DocumentoVenta.objects.filter(
        id_obra=obra, estado=DocumentoVenta.VIGENTE
    ).prefetch_related('pagos'))
    bruto_documentado = sum(d.monto_total for d in documentos)
    bruto_cobrado = sum(p.monto for d in documentos for p in d.pagos.all())
    saldo = max(0, bruto_documentado - bruto_cobrado)

    completo = bool(presupuesto and tiene_partidas and obra.estado == Obra.ESTADO_FINALIZADA
                    and cantidad_pendientes == 0 and not material_negativo and not reversas_sin_referencia)
    return {
        'obra_id': obra.id,
        'estado_obra': obra.estado,
        'presupuesto_id': presupuesto.id if presupuesto else None,
        'resumen_rentabilidad': {
            'ingreso_neto': ingreso_neto,
            'costo_materiales_real': costo_materiales,
            'costo_mano_obra_real': costo_horas,
            'costo_gastos_directos_real': costo_gastos,
            'costo_total_real': costo_real,
            'utilidad_neta_real': utilidad,
            'margen_real_porcentaje': margen,
            'es_estimacion_parcial': not completo,
            'ingreso_estimado_desde_bruto': estimado_desde_bruto,
        },
        'comparativa_partidas': {
            k: {'monto_cotizado': cotizado[k], 'monto_ejecutado': ejecutado[k],
                'desviacion_clp': ejecutado[k] - cotizado[k]}
            for k in ('materiales', 'mano_obra', 'gastos_directos')
        },
        'alertas': {
            'sin_presupuesto_detallado': not tiene_partidas,
            'alerta_sobrecosto': consumo is not None and consumo >= 80,
            'sobrecosto_confirmado': consumo is not None and consumo > 100,
            'porcentaje_consumo_presupuesto': consumo,
            'gastos_pendientes_aprobacion': cantidad_pendientes,
            'monto_gastos_pendientes_aprobacion': monto_pendientes,
            'cardex_costo_negativo': material_negativo,
            'reversas_cardex_sin_origen_valido': reversas_sin_referencia,
        },
        'estado_cuenta': {
            'origen': 'finanzas',
            'documentos_vigentes': len(documentos),
            'monto_total_bruto': bruto_documentado,
            'total_abonado': bruto_cobrado,
            'saldo_pendiente': saldo,
            'estado': 'SIN_DOCUMENTO' if not documentos else ('PAGADA' if saldo == 0 else 'PENDIENTE'),
            'advertencia_documentos_duplicados': len(documentos) > 1,
        },
        'flujo_caja': {
            'liquidez_caja_referencial': bruto_cobrado - costo_real,
            'nota': 'Cálculo referencial: cobros brutos menos costos registrados. No es utilidad neta ni descontó IVA/tributos.'
        }
    }


class ObraRentabilidadAPIView(APIView):
    permission_classes = [CanAccessFinanzasObra]

    def get(self, request, pk):
        obra = get_object_or_404(Obra.objects.select_related('id_presupuesto'), pk=pk)
        return Response(resumen_obra(obra))


class GastosObraAPIView(APIView):
    permission_classes = [CanManageTerreno]

    @staticmethod
    def obtener_obra(request, pk):
        user = request.user
        if not user.is_superuser and user.rol and user.rol.nombre_rol == Rol.TECNICO:
            return get_object_or_404(Obra, pk=pk, id_tecnico=user)
        return get_object_or_404(Obra, pk=pk)

    def get(self, request, pk):
        obra = self.obtener_obra(request, pk)
        gastos = GastoObra.objects.filter(obra=obra).order_by('-fecha_gasto', '-id')
        if not request.user.is_superuser and request.user.rol and request.user.rol.nombre_rol == Rol.TECNICO:
            gastos = gastos.filter(registrado_por=request.user)
        return Response([serializar_gasto(g) for g in gastos[:250]])

    @transaction.atomic
    def post(self, request, pk):
        obra = self.obtener_obra(request, pk)
        if obra.estado == Obra.ESTADO_CANCELADA:
            raise ValidationError({'obra': 'No se admiten gastos para obras canceladas.'})
        entrada = GastoEntrada(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        uid = datos.get('client_uuid')
        if uid:
            anterior = GastoObra.objects.filter(client_uuid=uid).first()
            if anterior:
                if anterior.obra_id != obra.id or anterior.registrado_por_id != request.user.pk:
                    raise ValidationError({'client_uuid': 'Identificador de operación ya utilizado.'})
                if any(getattr(anterior, campo) != datos[campo] for campo in ('categoria', 'descripcion', 'monto', 'fecha_gasto')):
                    raise ValidationError({'client_uuid': 'El reintento no coincide con el gasto anterior.'})
                return Response(serializar_gasto(anterior), status=status.HTTP_200_OK)
        try:
            with transaction.atomic():
                gasto = GastoObra.objects.create(obra=obra, registrado_por=request.user, **datos)
        except IntegrityError:
            # El índice UNIQUE protege contra reintentos simultáneos.
            if not uid:
                raise
            anterior = GastoObra.objects.filter(client_uuid=uid, obra=obra,
                                                 registrado_por=request.user).first()
            if anterior is None:
                raise ValidationError({'client_uuid': 'Identificador de operación ya utilizado.'})
            if any(getattr(anterior, campo) != datos[campo] for campo in ('categoria', 'descripcion', 'monto', 'fecha_gasto')):
                raise ValidationError({'client_uuid': 'El reintento no coincide con el gasto anterior.'})
            return Response(serializar_gasto(anterior), status=status.HTTP_200_OK)
        LogAuditoria.objects.create(
            usuario=request.user, tabla_afectada='obras_gasto', tipo_operacion=LogAuditoria.OP_INSERT,
            valor_anterior=None, valor_nuevo={'id_gasto': gasto.id, 'obra_id': obra.id,
                                               'monto': gasto.monto, 'estado': gasto.estado_aprobacion}
        )
        return Response(serializar_gasto(gasto), status=status.HTTP_201_CREATED)


class ValidarGastoAPIView(APIView):
    permission_classes = [IsAdminOAdministracion]

    @transaction.atomic
    def patch(self, request, pk):
        entrada = ValidarGastoEntrada(data=request.data)
        entrada.is_valid(raise_exception=True)
        gasto = get_object_or_404(GastoObra.objects.select_for_update(), pk=pk)
        if gasto.estado_aprobacion != GastoObra.PENDIENTE:
            raise ValidationError({'estado_aprobacion': 'El gasto ya fue procesado; no se puede cambiar de nuevo.'})
        gasto.estado_aprobacion = entrada.validated_data['estado_aprobacion']
        gasto.aprobado_por = request.user
        gasto.save(update_fields=['estado_aprobacion', 'aprobado_por'])
        LogAuditoria.objects.create(
            usuario=request.user, tabla_afectada='obras_gasto', tipo_operacion=LogAuditoria.OP_UPDATE,
            valor_anterior={'id_gasto': gasto.id, 'estado': GastoObra.PENDIENTE},
            valor_nuevo={'id_gasto': gasto.id, 'estado': gasto.estado_aprobacion}
        )
        return Response(serializar_gasto(gasto))
