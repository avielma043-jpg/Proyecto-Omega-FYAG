# Enlaza solicitudes públicas a clientes, presupuestos y obras existentes.
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('obras', '0004_solicitudservicio')]

    operations = [
        migrations.AddField(
            model_name='solicitudservicio', name='id_cliente',
            field=models.ForeignKey(to='obras.clientemandante', on_delete=django.db.models.deletion.PROTECT,
                                    null=True, blank=True, related_name='solicitudes_origen'),
        ),
        migrations.AddField(
            model_name='solicitudservicio', name='id_presupuesto',
            field=models.ForeignKey(to='obras.presupuesto', on_delete=django.db.models.deletion.PROTECT,
                                    null=True, blank=True, related_name='solicitudes_origen'),
        ),
        migrations.AddField(
            model_name='solicitudservicio', name='id_obra',
            field=models.OneToOneField(to='obras.obra', on_delete=django.db.models.deletion.PROTECT,
                                       null=True, blank=True, related_name='solicitud_origen'),
        ),
    ]
