"""Flujo interno: solicitud pública -> cliente -> presupuesto -> obra.

Los pasos son voluntarios, atómicos y reintentables. Ningún POST público puede
crear un cliente, aprobar presupuestos ni abrir obras.
"""
import re

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import LogAuditoria, Rol, Usuario
from .models import ClienteMandante, Obra, Presupuesto, SolicitudServicio
from .permissions import CanAccessFinanzasObra
from .views_solicitudes import SolicitudGestionSerializer


class ClienteDestinoSerializer(serializers.Serializer):
    id_cliente = serializers.IntegerField(min_value=1, required=False)
    rut = serializers.CharField(max_length=12, required=False, trim_whitespace=True)
    razon_social = serializers.CharField(max_length=200, required=False, trim_whitespace=True)
    giro = serializers.CharField(max_length=150, required=False, trim_whitespace=True)

    def validate(self, data):
        if 'id_cliente' in data:
            if len(data) != 1:
                raise serializers.ValidationError('Selecciona un cliente existente o registra uno nuevo, no ambos.')
        elif not all(data.get(x) for x in ('rut', 'razon_social', 'giro')):
            raise serializers.ValidationError('Para crear un cliente completa RUT, razón social y giro.')
        elif not re.fullmatch(r'\d{7,8}-[0-9Kk]', data['rut']):
            raise serializers.ValidationError({'rut': 'Usa el formato 12345678-9, sin puntos.'})
        return data


class PresupuestoSolicitudSerializer(serializers.Serializer):
    monto_total = serializers.IntegerField(min_value=1, max_value=2147483647)


class ConfirmacionClienteSerializer(serializers.Serializer):
    confirmado_por_cliente = serializers.BooleanField()
    observacion = serializers.CharField(min_length=8, max_length=500, trim_whitespace=True)

    def validate_confirmado_por_cliente(self, value):
        if not value:
            raise serializers.ValidationError('Confirma primero que el cliente aprobó el presupuesto.')
        return value


class ObraSolicitudSerializer(serializers.Serializer):
    tipo_servicio = serializers.CharField(max_length=100, required=False, allow_blank=True, trim_whitespace=True)
    id_tecnico = serializers.IntegerField(min_value=1, allow_null=True, required=False)


def _solicitud_bloqueada(pk):
    # Bloqueamos únicamente la solicitud. Las relaciones FK son opcionales
    # y select_related() genera LEFT JOIN; PostgreSQL no permite FOR UPDATE
    # sobre el lado nullable de esos JOIN.
    return get_object_or_404(
        SolicitudServicio.objects.select_for_update(), pk=pk
    )


def _verificar_no_descartada(solicitud):
    if solicitud.estado == 'Descartada':
        raise serializers.ValidationError({'solicitud': 'Esta solicitud está descartada. Cambia su estado antes de continuar.'})


def _registrar(usuario, solicitud, accion, antes, despues):
    LogAuditoria.objects.create(
        usuario=usuario,
        tabla_afectada='obras_solicitud_servicio',
        tipo_operacion=LogAuditoria.OP_UPDATE,
        valor_anterior={'id': solicitud.pk, **antes},
        valor_nuevo={'id': solicitud.pk, 'accion': accion, **despues},
    )


def _salida(solicitud, created):
    solicitud.refresh_from_db()
    return Response(SolicitudGestionSerializer(solicitud).data,
                    status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class _AccionInterna(APIView):
    permission_classes = [CanAccessFinanzasObra]
    http_method_names = ['post', 'options', 'head']


class VincularClienteAPIView(_AccionInterna):
    """Usa un cliente existente o lo crea por RUT único; una sola vez por solicitud."""

    @transaction.atomic
    def post(self, request, pk):
        payload = ClienteDestinoSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        solicitud = _solicitud_bloqueada(pk)
        _verificar_no_descartada(solicitud)
        if solicitud.id_cliente_id:
            actual = solicitud.id_cliente
            coincide = (data.get('id_cliente') == actual.pk if 'id_cliente' in data
                        else data['rut'].upper() == actual.rut.upper().replace('.', ''))
            if not coincide:
                raise serializers.ValidationError({'cliente': 'Esta solicitud ya está asociada a otro cliente.'})
            return _salida(solicitud, False)
        if 'id_cliente' in data:
            cliente = get_object_or_404(ClienteMandante, pk=data['id_cliente'])
        else:
            rut = data['rut'].upper()
            cuerpo, dv = rut.split('-')
            rut_con_puntos = f"{int(cuerpo):,}".replace(',', '.') + '-' + dv
            # Reutiliza fichas anteriores aunque se hayan escrito con puntos o DV minúsculo.
            cliente = ClienteMandante.objects.filter(
                Q(rut__iexact=rut) | Q(rut__iexact=rut_con_puntos)
            ).first()
            if cliente is None:
                cliente, _ = ClienteMandante.objects.get_or_create(
                    rut=rut,
                    defaults={'razon_social': data['razon_social'], 'giro': data['giro']},
                )
        solicitud.id_cliente = cliente
        if solicitud.estado == 'Nueva':
            solicitud.estado = 'En revisión'
            solicitud.save(update_fields=['id_cliente', 'estado'])
        else:
            solicitud.save(update_fields=['id_cliente'])
        _registrar(request.user, solicitud, 'Vincular cliente', {}, {'id_cliente': cliente.pk})
        return _salida(solicitud, True)


class CrearPresupuestoSolicitudAPIView(_AccionInterna):
    """Crea un presupuesto inicialmente Pendiente; no se aprueba automáticamente."""

    @transaction.atomic
    def post(self, request, pk):
        payload = PresupuestoSolicitudSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        solicitud = _solicitud_bloqueada(pk)
        _verificar_no_descartada(solicitud)
        if not solicitud.id_cliente_id:
            raise serializers.ValidationError({'cliente': 'Primero asocia un cliente a esta solicitud.'})
        monto = payload.validated_data['monto_total']
        if solicitud.id_presupuesto_id:
            if solicitud.id_presupuesto.monto_total != monto:
                raise serializers.ValidationError({'presupuesto': 'Ya existe un presupuesto. Modifica su monto en Clientes y Finanzas.'})
            return _salida(solicitud, False)
        presupuesto = Presupuesto.objects.create(
            id_cliente=solicitud.id_cliente, monto_total=monto,
            estado=Presupuesto.ESTADO_PENDIENTE,
        )
        solicitud.id_presupuesto = presupuesto
        solicitud.save(update_fields=['id_presupuesto'])
        _registrar(request.user, solicitud, 'Crear presupuesto', {},
                   {'id_presupuesto': presupuesto.pk, 'monto_total': monto, 'estado': presupuesto.estado})
        return _salida(solicitud, True)


class AprobarPresupuestoSolicitudAPIView(_AccionInterna):
    """Registra confirmación explícita y documentada del cliente, con auditoría."""

    @transaction.atomic
    def post(self, request, pk):
        payload = ConfirmacionClienteSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        solicitud = _solicitud_bloqueada(pk)
        _verificar_no_descartada(solicitud)
        if not solicitud.id_presupuesto_id:
            raise serializers.ValidationError({'presupuesto': 'Primero crea el presupuesto.'})
        presupuesto = Presupuesto.objects.select_for_update().get(pk=solicitud.id_presupuesto_id)
        if presupuesto.estado == Presupuesto.ESTADO_APROBADO:
            return _salida(solicitud, False)
        if presupuesto.estado != Presupuesto.ESTADO_PENDIENTE:
            raise serializers.ValidationError({'presupuesto': 'Un presupuesto rechazado no puede aprobarse desde esta solicitud.'})
        presupuesto.estado = Presupuesto.ESTADO_APROBADO
        presupuesto.save(update_fields=['estado'])
        detalle = payload.validated_data['observacion']
        solicitud.nota_interna = (solicitud.nota_interna + '\n' if solicitud.nota_interna else '') + 'Aprobación del cliente: ' + detalle
        solicitud.save(update_fields=['nota_interna'])
        _registrar(request.user, solicitud, 'Confirmar aprobación',
                   {'estado_presupuesto': 'Pendiente'},
                   {'id_presupuesto': presupuesto.pk, 'estado_presupuesto': 'Aprobado', 'observacion': detalle})
        return _salida(solicitud, True)


class CrearObraSolicitudAPIView(_AccionInterna):
    """Abre una sola obra, únicamente tras aprobar el presupuesto del mismo cliente."""

    @transaction.atomic
    def post(self, request, pk):
        payload = ObraSolicitudSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        solicitud = _solicitud_bloqueada(pk)
        _verificar_no_descartada(solicitud)
        if solicitud.id_obra_id:
            return _salida(solicitud, False)
        if not solicitud.id_presupuesto_id or not solicitud.id_cliente_id:
            raise serializers.ValidationError({'presupuesto': 'Primero vincula al cliente y crea su presupuesto.'})
        presupuesto = solicitud.id_presupuesto
        if presupuesto.id_cliente_id != solicitud.id_cliente_id or presupuesto.estado != Presupuesto.ESTADO_APROBADO:
            raise serializers.ValidationError({'presupuesto': 'El presupuesto debe estar aprobado y corresponder al cliente de la solicitud.'})
        tecnico = None
        id_tecnico = payload.validated_data.get('id_tecnico')
        if id_tecnico is not None:
            tecnico = Usuario.objects.filter(pk=id_tecnico, estado_activo=True, rol__nombre_rol=Rol.TECNICO).first()
            if tecnico is None:
                raise serializers.ValidationError({'id_tecnico': 'Selecciona un técnico activo con el perfil Técnico.'})
        servicio = payload.validated_data.get('tipo_servicio') or solicitud.tipo_servicio
        obra = Obra.objects.create(
            id_cliente=solicitud.id_cliente, id_presupuesto=presupuesto,
            id_tecnico=tecnico, tipo_servicio=servicio, estado=Obra.ESTADO_PROCESO,
        )
        solicitud.id_obra = obra
        solicitud.estado = 'Cerrada'  # Cierra la gestión comercial; la obra sigue En proceso.
        solicitud.save(update_fields=['id_obra', 'estado'])
        _registrar(request.user, solicitud, 'Crear obra', {},
                   {'id_obra': obra.pk, 'id_presupuesto': presupuesto.pk, 'estado_solicitud': 'Cerrada'})
        return _salida(solicitud, True)
