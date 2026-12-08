"""Documentos internos de venta y cobros; NO emite documentos tributarios del SII."""
import uuid
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


class DocumentoVenta(models.Model):
    VIGENTE = 'Vigente'
    ANULADO = 'Anulado'
    ESTADOS = [(VIGENTE, 'Vigente'), (ANULADO, 'Anulado')]
    TIPOS = [('Factura', 'Factura (registro)'), ('Boleta', 'Boleta (registro)'), ('Otro', 'Otro')]

    id_cliente = models.ForeignKey('obras.ClienteMandante', on_delete=models.PROTECT, related_name='documentos_venta')
    id_obra = models.ForeignKey('obras.Obra', on_delete=models.PROTECT, null=True, blank=True, related_name='documentos_venta')
    numero_referencia = models.CharField(max_length=60, unique=True, help_text='Identificador interno o referencia de documento existente')
    tipo_documento = models.CharField(max_length=20, choices=TIPOS, default='Factura')
    concepto = models.CharField(max_length=240)
    fecha_emision = models.DateField(default=timezone.localdate)
    fecha_vencimiento = models.DateField()
    monto_total = models.PositiveBigIntegerField(help_text='Monto total del documento en pesos chilenos, impuestos incluidos si corresponde')
    estado = models.CharField(max_length=12, choices=ESTADOS, default=VIGENTE)
    creado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='documentos_venta_creados')
    fecha_registro = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'finanzas_documento_venta'
        ordering = ['-fecha_emision', '-id']
        constraints = [models.CheckConstraint(condition=Q(monto_total__gt=0), name='fin_doc_monto_positivo')]

    def __str__(self):
        return f'{self.numero_referencia} / {self.id_cliente_id}'


class PagoCliente(models.Model):
    MEDIOS = [
        ('Transferencia', 'Transferencia'), ('Efectivo', 'Efectivo'),
        ('Tarjeta', 'Tarjeta'), ('Cheque', 'Cheque'), ('Otro', 'Otro'),
    ]
    id_documento = models.ForeignKey(DocumentoVenta, on_delete=models.PROTECT, related_name='pagos')
    monto = models.PositiveBigIntegerField()
    fecha_pago = models.DateField(default=timezone.localdate)
    medio_pago = models.CharField(max_length=20, choices=MEDIOS)
    referencia = models.CharField(max_length=120, blank=True, default='')
    client_uuid = models.UUIDField(unique=True, default=uuid.uuid4, editable=True, help_text='Identificador para evitar cobros duplicados por reintento')
    registrado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name='pagos_cliente_registrados')
    fecha_registro = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'finanzas_pago_cliente'
        ordering = ['-fecha_pago', '-id']
        constraints = [models.CheckConstraint(condition=Q(monto__gt=0), name='fin_pago_monto_positivo')]
