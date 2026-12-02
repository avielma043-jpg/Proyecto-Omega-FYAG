"""Datos mínimos no destructivos para una base de datos local de demostración."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from compras.models import Proveedor
from logistica.models import Articulo
from obras.models import ClienteMandante, Obra, Presupuesto


class Command(BaseCommand):
    help = "Agrega registros DEMO mínimos sin alterar stock, Cardex, usuarios o datos existentes."

    def add_arguments(self, parser):
        parser.add_argument(
            "--confirm", action="store_true", help="Confirma la carga en la base de datos local"
        )

    @transaction.atomic
    def handle(self, *args, **options):
        database_name = str(settings.DATABASES["default"]["NAME"])
        db = database_name.lower()
        entorno_de_pruebas = any(s in db for s in ("prueba", "demo", "test")) or db.endswith("_dev")
        if not settings.DEBUG or not entorno_de_pruebas:
            raise CommandError(
                "Carga bloqueada: requiere DJANGO_DEBUG=True y nombre de DB de prueba "
                "(prueba/demo/test o sufijo _dev)."
            )
        if not options["confirm"]:
            raise CommandError("Agrega --confirm para cargar datos de demostración en esa base.")

        creados = {"clientes": 0, "proveedores": 0, "articulos": 0, "presupuestos": 0, "obras": 0}

        clientes = [
            ("77000000-9", "DEMO - Frutícola Los Robles SpA", "Agroindustria"),
            ("77000001-7", "DEMO - Frigorífico del Sur SpA", "Refrigeración"),
        ]
        guardados = []
        for rut, nombre, giro in clientes:
            cliente, nuevo = ClienteMandante.objects.get_or_create(
                rut=rut, defaults={"razon_social": nombre, "giro": giro}
            )
            guardados.append(cliente)
            creados["clientes"] += int(nuevo)

        proveedores = [
            ("76000000-0", "DEMO - Suministros Técnicos SpA", "Chillán, Chile"),
            ("76000001-9", "DEMO - Repuestos Industriales SpA", "Concepción, Chile"),
        ]
        for rut, nombre, direccion in proveedores:
            _, nuevo = Proveedor.objects.get_or_create(
                rut=rut, defaults={"razon_social": nombre, "direccion": direccion}
            )
            creados["proveedores"] += int(nuevo)

        articulos = [
            ("DEMO-FYAG-001", "DEMO - Filtro secador", "Refrigeración", "unidad", 4, 25000),
            ("DEMO-FYAG-002", "DEMO - Válvula solenoide", "Refrigeración", "unidad", 3, 48000),
            ("DEMO-FYAG-003", "DEMO - Tubo de cobre", "Materiales", "metro", 10, 7500),
            ("DEMO-FYAG-004", "DEMO - Sensor de temperatura", "Instrumentación", "unidad", 2, 19500),
        ]
        for codigo, nombre, categoria, unidad, minimo, precio in articulos:
            _, nuevo = Articulo.objects.get_or_create(
                codigo_interno=codigo,
                defaults={
                    "nombre": nombre, "categoria": categoria, "unidad_medida": unidad,
                    "stock_minimo": minimo, "precio_lista_vigente": precio,
                    "stock_disponible": 0, "stock_comprometido": 0,
                },
            )
            creados["articulos"] += int(nuevo)

        presupuesto = Presupuesto.objects.filter(
            id_cliente=guardados[0], estado=Presupuesto.ESTADO_APROBADO,
            monto_total=1200000,
        ).first()
        if presupuesto is None:
            presupuesto = Presupuesto.objects.create(
                id_cliente=guardados[0], estado=Presupuesto.ESTADO_APROBADO,
                monto_total=1200000,
            )
            creados["presupuestos"] += 1

        titulo_obra = "DEMO - Mantenimiento preventivo cámara frigorífica"
        if not Obra.objects.filter(id_cliente=guardados[0], tipo_servicio=titulo_obra).exists():
            Obra.objects.create(
                id_cliente=guardados[0], id_presupuesto=presupuesto,
                tipo_servicio=titulo_obra, estado=Obra.ESTADO_PROCESO,
            )
            creados["obras"] += 1

        for nombre, total in creados.items():
            self.stdout.write(f"{nombre}: {total} nuevos")
        self.stdout.write(
            self.style.SUCCESS(
                "Carga terminada. No se crearon usuarios ni movimientos Cardex. "
                "El stock de los artículos DEMO comienza en cero; "
                "para ingresarlo usa Compras o Inventario desde la aplicación."
            )
        )
