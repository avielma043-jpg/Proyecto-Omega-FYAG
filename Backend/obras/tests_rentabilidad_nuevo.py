"""Pruebas de rentabilidad con datos del ERP FYAG, sin usar CuentaObra/PagoObra."""
import uuid
from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import LogAuditoria, Rol
from finanzas.models import DocumentoVenta, PagoCliente
from logistica.models import Articulo, Cardex
from .models import ClienteMandante, DetallePresupuesto, GastoObra, HorasTrabajadas, Obra, Presupuesto


class RentabilidadSeguroTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.rol_admin = Rol.objects.create(nombre_rol=Rol.ADMINISTRACION)
        cls.rol_tecnico = Rol.objects.create(nombre_rol=Rol.TECNICO)
        cls.rol_supervisor = Rol.objects.create(nombre_rol=Rol.SUPERVISOR)
        User = get_user_model()
        cls.admin = User.objects.create_user(username='rent_admin', rut='12999999-9', password='ClavePrueba123!', rol=cls.rol_admin)
        cls.tecnico = User.objects.create_user(username='rent_tecnico', rut='22999999-9', password='ClavePrueba123!', rol=cls.rol_tecnico)
        cls.supervisor = User.objects.create_user(username='rent_super', rut='32999999-9', password='ClavePrueba123!', rol=cls.rol_supervisor)
        cls.cliente = ClienteMandante.objects.create(rut='99999999-9', razon_social='Prueba Rentabilidad', giro='Refrigeración')
        cls.presupuesto = Presupuesto.objects.create(id_cliente=cls.cliente, monto_total=119000,
                                                     precio_venta_neto=100000, iva_estimado=19000,
                                                     estado=Presupuesto.ESTADO_APROBADO)
        DetallePresupuesto.objects.create(presupuesto=cls.presupuesto, tipo_item='MATERIAL',
                                         descripcion='Insumos', cantidad=2, costo_unitario_estimado=10000)
        DetallePresupuesto.objects.create(presupuesto=cls.presupuesto, tipo_item='MANO_OBRA',
                                         descripcion='Horas', cantidad=3, costo_unitario_estimado=10000)
        DetallePresupuesto.objects.create(presupuesto=cls.presupuesto, tipo_item='GASTO_DIRECTO',
                                         descripcion='Fletes', cantidad=1, costo_unitario_estimado=10000)
        cls.obra = Obra.objects.create(id_cliente=cls.cliente, id_presupuesto=cls.presupuesto,
                                      id_tecnico=cls.tecnico, tipo_servicio='Reparación')
        cls.articulo = Articulo.objects.create(codigo_interno='RENT-X', nombre='Repuesto rentabilidad',
                                               categoria='Pruebas', unidad_medida='Unidad')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)
        self.base = f'/api/obras/obras/{self.obra.id}/'

    def crear_gasto(self, monto=10000, categoria='FLETE', client_uuid=None):
        datos = {'categoria': categoria, 'descripcion': 'Transporte de prueba', 'monto': monto,
                 'fecha_gasto': '2026-12-08'}
        if client_uuid:
            datos['client_uuid'] = str(client_uuid)
        return self.client.post(self.base+'gastos/', datos, format='json')

    def test_costos_reales_y_comparativa(self):
        Cardex.objects.create(id_articulo=self.articulo, id_usuario=self.tecnico, id_obra=self.obra,
                              tipo_movimiento=Cardex.TIPO_EGRESO, cantidad=Decimal('2'), precio_unitario=5000)
        HorasTrabajadas.objects.create(id_obra=self.obra, id_tecnico=self.tecnico,
                                       cantidad_horas=Decimal('3'), costo_hora=10000)
        gasto = GastoObra.objects.create(obra=self.obra, registrado_por=self.tecnico,
                                        categoria='FLETE', descripcion='Flete', monto=10000,
                                        fecha_gasto=date(2026, 12, 8), estado_aprobacion=GastoObra.APROBADO)
        r = self.client.get(self.base+'rentabilidad/')
        self.assertEqual(r.status_code, 200, r.data)
        resumen = r.data['resumen_rentabilidad']
        self.assertEqual(resumen['ingreso_neto'], 100000)
        self.assertEqual(resumen['costo_materiales_real'], 10000)
        self.assertEqual(resumen['costo_mano_obra_real'], 30000)
        self.assertEqual(resumen['costo_gastos_directos_real'], 10000)
        self.assertEqual(resumen['costo_total_real'], 50000)
        self.assertEqual(resumen['utilidad_neta_real'], 50000)
        self.assertEqual(resumen['margen_real_porcentaje'], 50.0)
        self.assertEqual(r.data['comparativa_partidas']['materiales']['desviacion_clp'], -10000)
        self.assertTrue(r.data['alertas']['alerta_sobrecosto'])  # 50.000 / 60.000 >= 80%
        self.assertTrue(r.data['resumen_rentabilidad']['es_estimacion_parcial'])  # Obra aún en proceso

    def test_pendientes_no_cuentan_y_validacion_con_auditoria(self):
        r = self.crear_gasto()
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data['estado_aprobacion'], GastoObra.PENDIENTE)
        antes = self.client.get(self.base+'rentabilidad/').data
        self.assertEqual(antes['resumen_rentabilidad']['costo_gastos_directos_real'], 0)
        self.assertEqual(antes['alertas']['gastos_pendientes_aprobacion'], 1)
        aprobar = self.client.patch(f'/api/obras/gastos/{r.data["id"]}/validar/',
                                    {'estado_aprobacion': 'APROBADO'}, format='json')
        self.assertEqual(aprobar.status_code, 200, aprobar.data)
        despues = self.client.get(self.base+'rentabilidad/').data
        self.assertEqual(despues['resumen_rentabilidad']['costo_gastos_directos_real'], 10000)
        self.assertEqual(despues['alertas']['gastos_pendientes_aprobacion'], 0)
        self.assertTrue(LogAuditoria.objects.filter(tabla_afectada='obras_gasto').exists())
        repetir = self.client.patch(f'/api/obras/gastos/{r.data["id"]}/validar/',
                                    {'estado_aprobacion': 'RECHAZADO'}, format='json')
        self.assertEqual(repetir.status_code, 400)

    def test_rechazados_no_cuentan(self):
        r = self.crear_gasto()
        self.assertEqual(self.client.patch(f'/api/obras/gastos/{r.data["id"]}/validar/',
                                           {'estado_aprobacion': 'RECHAZADO'}, format='json').status_code, 200)
        datos = self.client.get(self.base+'rentabilidad/').data
        self.assertEqual(datos['resumen_rentabilidad']['costo_gastos_directos_real'], 0)

    def test_tecnico_no_puede_ver_rentabilidad_ni_aprobar(self):
        self.client.force_authenticate(user=self.tecnico)
        self.assertEqual(self.client.get(self.base+'rentabilidad/').status_code, 403)
        gasto = self.crear_gasto()
        self.assertEqual(gasto.status_code, 201, gasto.data)
        self.assertEqual(self.client.patch(f'/api/obras/gastos/{gasto.data["id"]}/validar/',
                                           {'estado_aprobacion': 'APROBADO'}, format='json').status_code, 403)

    def test_tecnico_obra_ajena_rechazado(self):
        otra = Obra.objects.create(id_cliente=self.cliente, tipo_servicio='Otra obra')
        self.client.force_authenticate(user=self.tecnico)
        self.assertEqual(self.client.get(f'/api/obras/obras/{otra.id}/gastos/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/obras/obras/{otra.id}/gastos/',
            {'categoria': 'OTRO', 'descripcion': 'No corresponde', 'monto': 10,
             'fecha_gasto': '2026-12-08'}, format='json').status_code, 404)

    def test_supervisor_ver_sin_aprobar(self):
        self.client.force_authenticate(user=self.supervisor)
        self.assertEqual(self.client.get(self.base+'rentabilidad/').status_code, 200)
        r = self.crear_gasto()
        self.assertEqual(r.status_code, 201)
        self.assertEqual(self.client.patch(f'/api/obras/gastos/{r.data["id"]}/validar/',
            {'estado_aprobacion': 'APROBADO'}, format='json').status_code, 403)

    def test_reintento_idempotente_no_duplica(self):
        uid = uuid.uuid4()
        primera = self.crear_gasto(client_uuid=uid)
        segunda = self.crear_gasto(client_uuid=uid)
        self.assertEqual((primera.status_code, segunda.status_code), (201, 200))
        self.assertEqual(GastoObra.objects.filter(client_uuid=uid).count(), 1)
        tercero = self.crear_gasto(monto=4000, client_uuid=uid)
        self.assertEqual(tercero.status_code, 400)

    def test_cardex_egresos_devoluciones_y_reversas(self):
        e = Cardex.objects.create(id_articulo=self.articulo, id_usuario=self.tecnico, id_obra=self.obra,
                                  tipo_movimiento=Cardex.TIPO_EGRESO, cantidad=Decimal('2'), precio_unitario=5000)
        d = Cardex.objects.create(id_articulo=self.articulo, id_usuario=self.tecnico, id_obra=self.obra,
                                  tipo_movimiento=Cardex.TIPO_DEVOLUCION, cantidad=Decimal('1'), precio_unitario=5000)
        r1 = Cardex.objects.create(id_articulo=self.articulo, id_usuario=self.admin, id_obra=self.obra,
                                   tipo_movimiento=Cardex.TIPO_REVERSA, cantidad=Decimal('1'), precio_unitario=5000,
                                   id_movimiento_original=e)
        r2 = Cardex.objects.create(id_articulo=self.articulo, id_usuario=self.admin, id_obra=self.obra,
                                   tipo_movimiento=Cardex.TIPO_REVERSA, cantidad=Decimal('1'), precio_unitario=5000,
                                   id_movimiento_original=d)
        datos = self.client.get(self.base+'rentabilidad/').data
        self.assertEqual(datos['resumen_rentabilidad']['costo_materiales_real'], 5000)

    def test_no_presupuesto_no_inventa_ingresos(self):
        obra = Obra.objects.create(id_cliente=self.cliente, tipo_servicio='Sin cotización')
        r = self.client.get(f'/api/obras/obras/{obra.pk}/rentabilidad/')
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.data['resumen_rentabilidad']['ingreso_neto'])
        self.assertIsNone(r.data['resumen_rentabilidad']['margen_real_porcentaje'])
        self.assertTrue(r.data['alertas']['sin_presupuesto_detallado'])

    def test_legacy_precio_neto_estimado(self):
        legacy = Presupuesto.objects.create(id_cliente=self.cliente, monto_total=119000)
        obra = Obra.objects.create(id_cliente=self.cliente, id_presupuesto=legacy, tipo_servicio='Antigua')
        r = self.client.get(f'/api/obras/obras/{obra.pk}/rentabilidad/')
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['resumen_rentabilidad']['ingreso_neto'], 100000)
        self.assertTrue(r.data['resumen_rentabilidad']['ingreso_estimado_desde_bruto'])

    def test_cobranza_se_lee_de_finanzas_sin_crear_otro_registro(self):
        doc = DocumentoVenta.objects.create(id_cliente=self.cliente, id_obra=self.obra,
                                            numero_referencia='RENT-TEST-001', concepto='Prueba',
                                            fecha_vencimiento=date(2026, 12, 20), monto_total=119000,
                                            creado_por=self.admin)
        PagoCliente.objects.create(id_documento=doc, monto=40000, medio_pago='Transferencia',
                                   registrado_por=self.admin)
        res = self.client.get(self.base+'rentabilidad/').data
        cuenta = res['estado_cuenta']
        self.assertEqual((cuenta['monto_total_bruto'], cuenta['total_abonado'], cuenta['saldo_pendiente']),
                         (119000, 40000, 79000))
        self.assertEqual(cuenta['origen'], 'finanzas')
        self.assertEqual(DocumentoVenta.objects.count(), 1)
        self.assertEqual(PagoCliente.objects.count(), 1)

    def test_solo_gastos_validos(self):
        self.assertEqual(self.crear_gasto(monto=-100).status_code, 400)
        self.assertEqual(self.crear_gasto(monto=0).status_code, 400)
        self.assertEqual(GastoObra.objects.count(), 0)
