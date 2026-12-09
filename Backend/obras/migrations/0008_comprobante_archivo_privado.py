"""Adjuntos privados a gastos; conserva ruta_comprobante para registros históricos."""
from django.db import migrations, models
import obras.comprobantes_private


class Migration(migrations.Migration):
    dependencies = [('obras', '0007_rentabilidad_gastos')]

    operations = [
        migrations.AddField(
            model_name='gastoobra',
            name='comprobante_archivo',
            field=models.FileField(
                blank=True, null=True, max_length=255,
                storage=obras.comprobantes_private.PrivateGastoStorage(),
                upload_to=obras.comprobantes_private.nombre_comprobante,
            ),
        ),
    ]
