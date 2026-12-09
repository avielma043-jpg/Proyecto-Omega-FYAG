from django.db.models import Sum
from django.utils import timezone
from rest_framework import serializers
from .models import DocumentoVenta, PagoCliente


class DocumentoVentaSerializer(serializers.ModelSerializer):
    cliente_nombre = serializers.CharField(source='id_cliente.razon_social', read_only=True)
    monto_cobrado = serializers.SerializerMethodField()
    saldo_pendiente = serializers.SerializerMethodField()
    situacion = serializers.SerializerMethodField()

    class Meta:
        model = DocumentoVenta
        fields = [
            'id', 'numero_referencia', 'tipo_documento', 'id_cliente', 'cliente_nombre',
            'id_obra', 'concepto', 'fecha_emision', 'fecha_vencimiento',
            'monto_total', 'estado', 'monto_cobrado', 'saldo_pendiente',
            'situacion', 'fecha_registro',
        ]
        read_only_fields = ['id', 'estado', 'monto_cobrado', 'saldo_pendiente', 'situacion', 'fecha_registro']

    def validate_numero_referencia(self, value):
        value = value.strip().upper()
        if len(value) < 3:
            raise serializers.ValidationError('Ingresa una referencia de al menos 3 caracteres.')
        if DocumentoVenta.objects.filter(numero_referencia=value).exists():
            raise serializers.ValidationError('Ya existe un documento con esa referencia.')
        return value

    def validate_monto_total(self, value):
        if value <= 0:
            raise serializers.ValidationError('El monto debe ser mayor que cero.')
        return value

    def validate(self, attrs):
        cliente = attrs['id_cliente']
        obra = attrs.get('id_obra')
        if obra and obra.id_cliente_id != cliente.id:
            raise serializers.ValidationError({'id_obra': 'La obra no pertenece al cliente seleccionado.'})
        if attrs['fecha_vencimiento'] < attrs.get('fecha_emision', timezone.localdate()):
            raise serializers.ValidationError({'fecha_vencimiento': 'La fecha de vencimiento no puede ser anterior a la emisión.'})
        return attrs

    def _pagado(self, obj):
        if hasattr(obj, 'pagado_calculado'):
            return int(obj.pagado_calculado or 0)
        return int(obj.pagos.aggregate(total=Sum('monto'))['total'] or 0)

    def get_monto_cobrado(self, obj):
        return self._pagado(obj)

    def get_saldo_pendiente(self, obj):
        return max(0, obj.monto_total - self._pagado(obj))

    def get_situacion(self, obj):
        if obj.estado == DocumentoVenta.ANULADO:
            return 'Anulado'
        pagado = self._pagado(obj)
        if pagado >= obj.monto_total:
            return 'Pagado'
        if obj.fecha_vencimiento < timezone.localdate():
            return 'Vencido'
        return 'Pago parcial' if pagado else 'Pendiente'


class PagoClienteSerializer(serializers.ModelSerializer):
    # Sin UniqueValidator de DRF: la API reconoce UUID repetido y devuelve el pago existente.
    # La unicidad sigue garantizada en PostgreSQL.
    client_uuid = serializers.UUIDField(required=True, validators=[])

    class Meta:
        model = PagoCliente
        fields = [
            'id', 'id_documento', 'monto', 'fecha_pago', 'medio_pago',
            'referencia', 'client_uuid', 'fecha_registro',
        ]
        read_only_fields = ['id', 'fecha_registro']
        extra_kwargs = {'client_uuid': {'required': True}}

    def validate_monto(self, value):
        if value <= 0:
            raise serializers.ValidationError('El abono debe ser mayor que cero.')
        return value
