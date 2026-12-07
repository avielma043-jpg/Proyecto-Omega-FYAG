# Migración de solicitudes para el portal público FYAG.
from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [('obras', '0003_hojaservicio_client_uuid')]

    operations = [
        migrations.CreateModel(
            name='SolicitudServicio',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('nombre', models.CharField(max_length=120)),
                ('empresa', models.CharField(blank=True, default='', max_length=150)),
                ('email', models.EmailField(max_length=254)),
                ('telefono', models.CharField(max_length=25)),
                ('comuna', models.CharField(max_length=100)),
                ('tipo_servicio', models.CharField(max_length=60)),
                ('descripcion', models.TextField(max_length=2000)),
                ('acepta_contacto', models.BooleanField(default=False)),
                ('estado', models.CharField(choices=[('Nueva','Nueva'),('En revisión','En revisión'),('Contactada','Contactada'),('Cerrada','Cerrada'),('Descartada','Descartada')], default='Nueva', max_length=24)),
                ('nota_interna', models.TextField(blank=True, default='')),
                ('fecha_creacion', models.DateTimeField(auto_now_add=True)),
            ],
            options={'db_table':'obras_solicitud_servicio','ordering':['-fecha_creacion']},
        )
    ]
