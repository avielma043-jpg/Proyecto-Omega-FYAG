"""Gastos reales de obra, agregados tras el cotizador 0006 sin tocar finanzas."""
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ('obras', '0006_cotizador_inteligente'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='GastoObra',
            fields=[
                ('id', models.AutoField(primary_key=True, serialize=False)),
                ('categoria', models.CharField(max_length=20, choices=[
                    ('VIATICO', 'Viáticos y alimentación'),
                    ('FLETE', 'Flete y transporte'),
                    ('ARRIENDO', 'Arriendo de equipos'),
                    ('SUBCONTRATO', 'Subcontratación'),
                    ('OTRO', 'Otro gasto directo'),
                ])),
                ('descripcion', models.CharField(max_length=255)),
                ('monto', models.PositiveBigIntegerField()),
                ('fecha_gasto', models.DateField()),
                ('numero_documento', models.CharField(max_length=50, blank=True, default='')),
                ('ruta_comprobante', models.CharField(max_length=500, blank=True, default='')),
                ('estado_aprobacion', models.CharField(max_length=15, default='PENDIENTE', choices=[
                    ('PENDIENTE', 'Pendiente'), ('APROBADO', 'Aprobado'), ('RECHAZADO', 'Rechazado'),
                ])),
                ('client_uuid', models.UUIDField(null=True, blank=True, unique=True, db_index=True)),
                ('creado_en', models.DateTimeField(auto_now_add=True)),
                ('aprobado_por', models.ForeignKey(to=settings.AUTH_USER_MODEL,
                    on_delete=django.db.models.deletion.PROTECT, null=True, blank=True,
                    related_name='gastos_obra_aprobados')),
                ('obra', models.ForeignKey(to='obras.obra', on_delete=django.db.models.deletion.PROTECT,
                    related_name='gastos_directos')),
                ('registrado_por', models.ForeignKey(to=settings.AUTH_USER_MODEL,
                    on_delete=django.db.models.deletion.PROTECT, related_name='gastos_obra_rendidos')),
            ],
            options={
                'db_table': 'obras_gasto',
                'ordering': ['-fecha_gasto', '-id'],
                'constraints': [models.CheckConstraint(condition=models.Q(monto__gt=0), name='obras_gasto_monto_positivo')],
            },
        ),
    ]
