# Generada para la fase 1 de ventas y cobranza interna de Omega.
import django.db.models.deletion
import django.utils.timezone
import uuid
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True
    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('obras', '0001_initial'),
    ]
    operations = [
        migrations.CreateModel(
            name='DocumentoVenta',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('numero_referencia', models.CharField(help_text='Identificador interno o referencia de documento existente', max_length=60, unique=True)),
                ('tipo_documento', models.CharField(choices=[('Factura', 'Factura (registro)'), ('Boleta', 'Boleta (registro)'), ('Otro', 'Otro')], default='Factura', max_length=20)),
                ('concepto', models.CharField(max_length=240)),
                ('fecha_emision', models.DateField(default=django.utils.timezone.localdate)),
                ('fecha_vencimiento', models.DateField()),
                ('monto_total', models.PositiveBigIntegerField(help_text='Monto total del documento en pesos chilenos, impuestos incluidos si corresponde')),
                ('estado', models.CharField(choices=[('Vigente', 'Vigente'), ('Anulado', 'Anulado')], default='Vigente', max_length=12)),
                ('fecha_registro', models.DateTimeField(auto_now_add=True)),
                ('creado_por', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='documentos_venta_creados', to=settings.AUTH_USER_MODEL)),
                ('id_cliente', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='documentos_venta', to='obras.clientemandante')),
                ('id_obra', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='documentos_venta', to='obras.obra')),
            ],
            options={'db_table': 'finanzas_documento_venta', 'ordering': ['-fecha_emision', '-id']},
        ),
        migrations.CreateModel(
            name='PagoCliente',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('monto', models.PositiveBigIntegerField()),
                ('fecha_pago', models.DateField(default=django.utils.timezone.localdate)),
                ('medio_pago', models.CharField(choices=[('Transferencia', 'Transferencia'), ('Efectivo', 'Efectivo'), ('Tarjeta', 'Tarjeta'), ('Cheque', 'Cheque'), ('Otro', 'Otro')], max_length=20)),
                ('referencia', models.CharField(blank=True, default='', max_length=120)),
                ('client_uuid', models.UUIDField(default=uuid.uuid4, help_text='Identificador para evitar cobros duplicados por reintento', unique=True)),
                ('fecha_registro', models.DateTimeField(auto_now_add=True)),
                ('id_documento', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='pagos', to='finanzas.documentoventa')),
                ('registrado_por', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='pagos_cliente_registrados', to=settings.AUTH_USER_MODEL)),
            ],
            options={'db_table': 'finanzas_pago_cliente', 'ordering': ['-fecha_pago', '-id']},
        ),
        migrations.AddConstraint(model_name='documentoventa', constraint=models.CheckConstraint(condition=models.Q(('monto_total__gt', 0)), name='fin_doc_monto_positivo')),
        migrations.AddConstraint(model_name='pagocliente', constraint=models.CheckConstraint(condition=models.Q(('monto__gt', 0)), name='fin_pago_monto_positivo')),
    ]
