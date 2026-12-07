"""Solicitudes públicas y bandeja interna de FYAG. No exponer datos privados al público."""
from rest_framework import generics, serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from django.db import transaction

from core.models import LogAuditoria
from .models import SolicitudServicio
from .permissions import CanAccessFinanzasObra


TIPOS_SERVICIO = (
    'Visita técnica',
    'Mantención preventiva',
    'Reparación de equipo',
    'Proyecto de refrigeración',
    'Climatización',
    'Otro',
)


class LimiteSolicitudesPublicas(SimpleRateThrottle):
    """Límite básico por IP para la demostración; producción requiere caché compartida."""
    scope = 'solicitud_publica_fyag'
    rate = '6/hour'

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class SolicitudPublicaSerializer(serializers.ModelSerializer):
    sitio_web = serializers.CharField(required=False, allow_blank=True, write_only=True, max_length=100)

    class Meta:
        model = SolicitudServicio
        fields = ['nombre', 'empresa', 'email', 'telefono', 'comuna', 'tipo_servicio',
                  'descripcion', 'acepta_contacto', 'sitio_web']

    def validate_nombre(self, value):
        if len(value.strip()) < 3:
            raise serializers.ValidationError('Ingresa tu nombre completo.')
        return value.strip()

    def validate_empresa(self, value):
        return value.strip()

    def validate_telefono(self, value):
        telefono = value.strip()
        if not 8 <= len(telefono) <= 25:
            raise serializers.ValidationError('Ingresa un teléfono de contacto válido.')
        return telefono

    def validate_comuna(self, value):
        if len(value.strip()) < 2:
            raise serializers.ValidationError('Indica la comuna donde necesitas atención.')
        return value.strip()

    def validate_tipo_servicio(self, value):
        if value not in TIPOS_SERVICIO:
            raise serializers.ValidationError('Selecciona un tipo de atención válido.')
        return value

    def validate_descripcion(self, value):
        if len(value.strip()) < 15:
            raise serializers.ValidationError('Describe tu necesidad con al menos 15 caracteres.')
        return value.strip()

    def validate_acepta_contacto(self, value):
        if not value:
            raise serializers.ValidationError('Debes autorizar el contacto para enviar la solicitud.')
        return value

    def validate_sitio_web(self, value):
        if value.strip():
            raise serializers.ValidationError('No se pudo validar la solicitud.')
        return value

    def create(self, validated_data):
        validated_data.pop('sitio_web', None)
        return SolicitudServicio.objects.create(**validated_data)


class SolicitudGestionSerializer(serializers.ModelSerializer):
    cliente_nombre = serializers.CharField(source='id_cliente.razon_social', read_only=True, default=None)
    presupuesto_estado = serializers.CharField(source='id_presupuesto.estado', read_only=True, default=None)
    presupuesto_monto = serializers.IntegerField(source='id_presupuesto.monto_total', read_only=True, default=None)
    obra_estado = serializers.CharField(source='id_obra.estado', read_only=True, default=None)

    class Meta:
        model = SolicitudServicio
        fields = ['id', 'id_cliente', 'cliente_nombre', 'id_presupuesto', 'presupuesto_estado',
                  'presupuesto_monto', 'id_obra', 'obra_estado', 'nombre', 'empresa', 'email', 'telefono', 'comuna',
                  'tipo_servicio', 'descripcion', 'estado', 'nota_interna', 'fecha_creacion']
        read_only_fields = ['id', 'nombre', 'empresa', 'email', 'telefono', 'comuna',
                            'tipo_servicio', 'descripcion', 'fecha_creacion', 'id_cliente', 'id_presupuesto', 'id_obra', 'cliente_nombre', 'presupuesto_estado', 'presupuesto_monto', 'obra_estado']


class SolicitudPublicaAPIView(generics.CreateAPIView):
    """POST anónimo. Nunca incluye lectura/listado de datos de clientes."""
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LimiteSolicitudesPublicas]
    serializer_class = SolicitudPublicaSerializer

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        solicitud = serializer.save()
        return Response({'id': solicitud.id, 'mensaje': 'Solicitud registrada.'}, status=status.HTTP_201_CREATED)


class SolicitudListaAPIView(generics.ListAPIView):
    """Solo perfiles de gestión pueden leer los datos personales."""
    serializer_class = SolicitudGestionSerializer
    permission_classes = [CanAccessFinanzasObra]

    def get_queryset(self):
        qs = SolicitudServicio.objects.select_related('id_cliente', 'id_presupuesto', 'id_obra').all()
        estado = self.request.query_params.get('estado', '').strip()
        if estado and estado in dict(SolicitudServicio.ESTADOS):
            qs = qs.filter(estado=estado)
        return qs[:200]


class SolicitudDetalleAPIView(generics.RetrieveUpdateAPIView):
    """Solo permite actualizar estado y nota interna; audita cada cambio."""
    queryset = SolicitudServicio.objects.select_related('id_cliente', 'id_presupuesto', 'id_obra').all()
    serializer_class = SolicitudGestionSerializer
    permission_classes = [CanAccessFinanzasObra]
    http_method_names = ['get', 'patch', 'head', 'options']

    @transaction.atomic
    def perform_update(self, serializer):
        previo = serializer.instance
        antes = {'estado': previo.estado, 'nota_interna': previo.nota_interna}
        actualizado = serializer.save()
        despues = {'estado': actualizado.estado, 'nota_interna': actualizado.nota_interna}
        if antes != despues:
            LogAuditoria.objects.create(
                usuario=self.request.user,
                tabla_afectada='obras_solicitud_servicio',
                tipo_operacion=LogAuditoria.OP_UPDATE,
                valor_anterior={'id': actualizado.pk, **antes},
                valor_nuevo={'id': actualizado.pk, **despues},
            )
