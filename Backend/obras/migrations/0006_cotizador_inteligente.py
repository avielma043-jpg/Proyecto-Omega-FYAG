"""Campos y partidas del Cotizador Inteligente, sin modificar ni borrar presupuestos existentes.

Se crea 0006 para conservar nuestras 0004/0005 de Solicitudes (Javier usa 0004
para cambios distintos; no copiar ni reemplazar su archivo 0004).
"""
from decimal import Decimal
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [('obras', '0005_solicitud_flujo'), ('logistica', '0004_cardex_client_uuid')]

    operations = [
        migrations.AddField(model_name='presupuesto', name='costo_teorico_total', field=models.IntegerField(default=0)),
        migrations.AddField(model_name='presupuesto', name='precio_venta_neto', field=models.IntegerField(default=0)),
        migrations.AddField(model_name='presupuesto', name='iva_estimado', field=models.IntegerField(default=0)),
        migrations.AddField(model_name='presupuesto', name='margen_objetivo_porcentaje', field=models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('30.00'))),
        migrations.AddField(model_name='presupuesto', name='factor_imprevistos_porcentaje', field=models.DecimalField(max_digits=5, decimal_places=2, default=Decimal('5.00'))),
        migrations.CreateModel(
            name='DetallePresupuesto',
            fields=[
                ('id', models.AutoField(primary_key=True, serialize=False)),
                ('tipo_item', models.CharField(max_length=20, choices=[('MATERIAL','Material'),('MANO_OBRA','Mano de obra'),('GASTO_DIRECTO','Gasto directo')])),
                ('descripcion', models.CharField(max_length=255)),
                ('cantidad', models.DecimalField(max_digits=10, decimal_places=2)),
                ('costo_unitario_estimado', models.IntegerField(default=0)),
                ('articulo', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name='detalles_presupuesto', to='logistica.articulo')),
                ('presupuesto', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='detalles', to='obras.presupuesto')),
            ],
            options={'db_table':'obras_detalle_presupuesto', 'ordering':['id']},
        ),
    ]
