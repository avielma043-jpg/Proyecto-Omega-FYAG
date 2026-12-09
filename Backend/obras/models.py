"""
Modelos de datos para el módulo de Clientes, Obras y Terreno (Proyecto Omega).
"""
from decimal import Decimal
from django.db import models
from django.conf import settings
from .comprobantes_private import PrivateGastoStorage, nombre_comprobante


class ClienteMandante(models.Model):
    id = models.AutoField(primary_key=True)
    rut = models.CharField(max_length=12, unique=True)
    razon_social = models.CharField(max_length=200)
    giro = models.CharField(max_length=150)

    class Meta:
        db_table = 'obras_cliente_mandante'


class ContactoCliente(models.Model):
    id = models.AutoField(primary_key=True)
    id_cliente = models.ForeignKey(ClienteMandante, on_delete=models.CASCADE, related_name='contactos')
    nombre = models.CharField(max_length=150)
    rut = models.CharField(max_length=12)
    cargo = models.CharField(max_length=100)
    email = models.EmailField()
    telefono = models.CharField(max_length=20)

    class Meta:
        db_table = 'obras_contacto_cliente'


class Presupuesto(models.Model):
    ESTADO_PENDIENTE = 'Pendiente'
    ESTADO_APROBADO = 'Aprobado'
    ESTADO_RECHAZADO = 'Rechazado'

    ESTADO_CHOICES = [
        (ESTADO_PENDIENTE, 'Pendiente'),
        (ESTADO_APROBADO, 'Aprobado'),
        (ESTADO_RECHAZADO, 'Rechazado'),
    ]

    id = models.AutoField(primary_key=True)
    id_cliente = models.ForeignKey(ClienteMandante, on_delete=models.PROTECT, related_name='presupuestos')
    estado = models.CharField(max_length=20, choices=ESTADO_CHOICES, default=ESTADO_PENDIENTE)
    
    # Restricción: Financiero siempre en Integer
    monto_total = models.IntegerField(default=0)
    # Extensión no destructiva: Javier / Cotizador Inteligente.
    costo_teorico_total = models.IntegerField(default=0)
    precio_venta_neto = models.IntegerField(default=0)
    iva_estimado = models.IntegerField(default=0)
    margen_objetivo_porcentaje = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('30.00'))
    factor_imprevistos_porcentaje = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('5.00'))

    class Meta:
        db_table = 'obras_presupuesto'


class DetallePresupuesto(models.Model):
    TIPO_MATERIAL = 'MATERIAL'
    TIPO_MANO_OBRA = 'MANO_OBRA'
    TIPO_GASTO_DIRECTO = 'GASTO_DIRECTO'
    TIPO_CHOICES = [
        (TIPO_MATERIAL, 'Material'),
        (TIPO_MANO_OBRA, 'Mano de obra'),
        (TIPO_GASTO_DIRECTO, 'Gasto directo'),
    ]
    id = models.AutoField(primary_key=True)
    presupuesto = models.ForeignKey(Presupuesto, on_delete=models.CASCADE, related_name='detalles')
    tipo_item = models.CharField(max_length=20, choices=TIPO_CHOICES)
    articulo = models.ForeignKey('logistica.Articulo', on_delete=models.PROTECT, null=True, blank=True, related_name='detalles_presupuesto')
    descripcion = models.CharField(max_length=255)
    cantidad = models.DecimalField(max_digits=10, decimal_places=2)
    costo_unitario_estimado = models.IntegerField(default=0)

    class Meta:
        db_table = 'obras_detalle_presupuesto'
        ordering = ['id']


class Obra(models.Model):
    ESTADO_PROCESO = 'En proceso'
    ESTADO_FINALIZADA = 'Finalizada'
    ESTADO_SUSPENDIDA = 'Suspendida'
    ESTADO_CANCELADA = 'Cancelada'

    ESTADO_CHOICES = [
        (ESTADO_PROCESO, 'En proceso'),
        (ESTADO_FINALIZADA, 'Finalizada'),
        (ESTADO_SUSPENDIDA, 'Suspendida'),
        (ESTADO_CANCELADA, 'Cancelada'),
    ]

    id = models.AutoField(primary_key=True)
    id_presupuesto = models.ForeignKey(Presupuesto, on_delete=models.PROTECT, null=True, blank=True)
    id_cliente = models.ForeignKey(ClienteMandante, on_delete=models.PROTECT, related_name='obras')
    id_tecnico = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    
    client_uuid = models.UUIDField(unique=True, null=True, blank=True, db_index=True, help_text="UUID v4 generado en dispositivo para idempotencia offline")

    tipo_servicio = models.CharField(max_length=100)
    estado = models.CharField(max_length=30, choices=ESTADO_CHOICES, default=ESTADO_PROCESO)
    fecha_creacion = models.DateField(auto_now_add=True)

    class Meta:
        db_table = 'obras_obra'


class GastoObra(models.Model):
    """Rendición con aprobación; sólo aprobados forman parte del costo real."""
    PENDIENTE = 'PENDIENTE'
    APROBADO = 'APROBADO'
    RECHAZADO = 'RECHAZADO'
    CATEGORIAS = [
        ('VIATICO', 'Viáticos y alimentación'),
        ('FLETE', 'Flete y transporte'),
        ('ARRIENDO', 'Arriendo de equipos'),
        ('SUBCONTRATO', 'Subcontratación'),
        ('OTRO', 'Otro gasto directo'),
    ]
    ESTADOS = [
        (PENDIENTE, 'Pendiente'),
        (APROBADO, 'Aprobado'),
        (RECHAZADO, 'Rechazado'),
    ]

    id = models.AutoField(primary_key=True)
    obra = models.ForeignKey('obras.Obra', on_delete=models.PROTECT, related_name='gastos_directos')
    categoria = models.CharField(max_length=20, choices=CATEGORIAS)
    descripcion = models.CharField(max_length=255)
    monto = models.PositiveBigIntegerField()
    fecha_gasto = models.DateField()
    numero_documento = models.CharField(max_length=50, blank=True, default='')
    ruta_comprobante = models.CharField(max_length=500, blank=True, default='')
    comprobante_archivo = models.FileField(blank=True, null=True, max_length=255, storage=PrivateGastoStorage(), upload_to=nombre_comprobante)
    estado_aprobacion = models.CharField(max_length=15, choices=ESTADOS, default=PENDIENTE)
    client_uuid = models.UUIDField(null=True, blank=True, unique=True, db_index=True)
    registrado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                       related_name='gastos_obra_rendidos')
    aprobado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                     null=True, blank=True, related_name='gastos_obra_aprobados')
    creado_en = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'obras_gasto'
        ordering = ['-fecha_gasto', '-id']
        constraints = [models.CheckConstraint(condition=models.Q(monto__gt=0), name='obras_gasto_monto_positivo')]


class HojaServicio(models.Model):
    id = models.AutoField(primary_key=True)
    client_uuid = models.UUIDField(unique=True, null=True, blank=True, db_index=True, help_text="UUID v4 generado en dispositivo para idempotencia offline")

    id_obra = models.ForeignKey(Obra, on_delete=models.CASCADE, related_name='hojas_servicio')
    fecha_servicio = models.DateTimeField(auto_now_add=True)
    
    # Restricciones: URL para fotos en cloud y TextField para firmas muy largas en Base64
    ruta_fotografia = models.URLField(max_length=500, blank=True, null=True)
    firma_canvas_base64 = models.TextField(blank=True, null=True)
    estado_firma = models.BooleanField(default=False)

    class Meta:
        db_table = 'obras_hoja_servicio'


class HorasTrabajadas(models.Model):
    id = models.AutoField(primary_key=True)
    id_obra = models.ForeignKey(Obra, on_delete=models.CASCADE, related_name='horas_trabajadas')
    id_tecnico = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    
    # Restricciones: Horas en decimal (ej. 2.5 horas), costo monetario en enteros
    cantidad_horas = models.DecimalField(max_digits=5, decimal_places=2)
    costo_hora = models.IntegerField()

    class Meta:
        db_table = 'obras_horas_trabajadas'

class SolicitudServicio(models.Model):
    """Solicitud pública de atención; no crea clientes, presupuestos u obras automáticamente."""
    ESTADOS = [
        ('Nueva', 'Nueva'),
        ('En revisión', 'En revisión'),
        ('Contactada', 'Contactada'),
        ('Cerrada', 'Cerrada'),
        ('Descartada', 'Descartada'),
    ]
    nombre = models.CharField(max_length=120)
    empresa = models.CharField(max_length=150, blank=True, default='')
    email = models.EmailField(max_length=254)
    telefono = models.CharField(max_length=25)
    comuna = models.CharField(max_length=100)
    tipo_servicio = models.CharField(max_length=60)
    descripcion = models.TextField(max_length=2000)
    acepta_contacto = models.BooleanField(default=False)
    estado = models.CharField(max_length=24, choices=ESTADOS, default='Nueva')
    nota_interna = models.TextField(blank=True, default='')
    # Asociaciones creadas solo por acciones internas autorizadas.
    id_cliente = models.ForeignKey(ClienteMandante, on_delete=models.PROTECT,
                                   related_name='solicitudes_origen', null=True, blank=True)
    id_presupuesto = models.ForeignKey(Presupuesto, on_delete=models.PROTECT,
                                       related_name='solicitudes_origen', null=True, blank=True)
    id_obra = models.OneToOneField(Obra, on_delete=models.PROTECT,
                                   related_name='solicitud_origen', null=True, blank=True)
    fecha_creacion = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'obras_solicitud_servicio'
        ordering = ['-fecha_creacion']
