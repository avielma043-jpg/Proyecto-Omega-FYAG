"""Pagos de documentos de compra; no altera Finanzas ni Obras."""
import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('compras', '0001_initial'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name='documentocompra',
            name='fecha_vencimiento',
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='documentocompra',
            name='estado_pago',
            field=models.CharField(max_length=15, default='PENDIENTE', choices=[
                ('PENDIENTE', 'Pendiente'), ('ABONADA', 'Abonada'), ('PAGADA', 'Pagada'),
            ]),
        ),
        migrations.CreateModel(
            name='PagoCompra',
            fields=[
                ('id', models.AutoField(primary_key=True, serialize=False)),
                ('client_uuid', models.UUIDField(default=uuid.uuid4, unique=True, editable=False)),
                ('tipo_pago', models.CharField(max_length=15, choices=[('ABONO','Abono parcial'),('PAGO_TOTAL','Pago total')])),
                ('monto', models.IntegerField()),
                ('fecha_pago', models.DateField()),
                ('medio_pago', models.CharField(max_length=20, choices=[('TRANSFERENCIA','Transferencia'),('EFECTIVO','Efectivo'),('CHEQUE','Cheque'),('TARJETA','Tarjeta')])),
                ('referencia_comprobante', models.CharField(max_length=100, blank=True, default='')),
                ('estado', models.CharField(max_length=15, default='ACTIVO', choices=[('ACTIVO','Activo'),('ANULADO','Anulado')])),
                ('motivo_anulacion', models.TextField(blank=True, default='')),
                ('creado_en', models.DateTimeField(auto_now_add=True)),
                ('documento', models.ForeignKey(to='compras.documentocompra', on_delete=django.db.models.deletion.PROTECT, related_name='pagos')),
                ('registrado_por', models.ForeignKey(to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT, related_name='pagos_compras_registrados')),
            ],
            options={'db_table':'compras_pago','ordering':['-fecha_pago','-id']},
        ),
    ]
