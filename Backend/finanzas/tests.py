"""Pruebas de cobros; se ejecutan con una base temporal de Django."""
import uuid
from datetime import date, timedelta
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient
from core.models import Rol, Usuario
from obras.models import ClienteMandante, Obra
from .models import DocumentoVenta, PagoCliente


class FinanzasTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        rol_admin = Rol.objects.create(nombre_rol=Rol.ADMINISTRACION)
        rol_tecnico = Rol.objects.create(nombre_rol=Rol.TECNICO)
        cls.usuario = Usuario.objects.create_user(username='finanzas_test', password='UnPassword123!', rut='12345678-9', rol=rol_admin)
        cls.tecnico = Usuario.objects.create_user(username='tecnico_finanzas_test', password='UnPassword123!', rut='87654321-K', rol=rol_tecnico)
        cls.cliente = ClienteMandante.objects.create(rut='11111111-1', razon_social='Cliente de prueba', giro='Servicios')
        cls.otro_cliente = ClienteMandante.objects.create(rut='22222222-2', razon_social='Otro cliente', giro='Servicios')
        cls.obra = Obra.objects.create(id_cliente=cls.cliente, tipo_servicio='Mantención de prueba')

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.usuario)

    def crear_documento(self, referencia='DOC-FIN-001', monto=150000):
        hoy = date.today()
        return self.client.post('/api/finanzas/documentos/', {
            'numero_referencia': referencia,
            'tipo_documento': 'Factura',
            'id_cliente': self.cliente.pk,
            'id_obra': self.obra.pk,
            'concepto': 'Servicio de mantención',
            'fecha_emision': hoy.isoformat(),
            'fecha_vencimiento': (hoy + timedelta(days=20)).isoformat(),
            'monto_total': monto,
        }, format='json')

    def crear_pago(self, doc_id, monto, token=None):
        return self.client.post('/api/finanzas/pagos/', {
            'id_documento': doc_id,
            'monto': monto,
            'fecha_pago': date.today().isoformat(),
            'medio_pago': 'Transferencia',
            'referencia': 'Transf prueba',
            'client_uuid': str(token or uuid.uuid4()),
        }, format='json')

    def test_documento_y_dos_abonos_y_resumen(self):
        r = self.crear_documento()
        self.assertEqual(r.status_code, 201, r.data)
        doc = r.data['id']
        self.assertEqual(self.crear_pago(doc, 40000).status_code, 201)
        self.assertEqual(self.crear_pago(doc, 50000).status_code, 201)
        detalle = self.client.get(f'/api/finanzas/documentos/{doc}/')
        self.assertEqual(detalle.data['monto_cobrado'], 90000)
        self.assertEqual(detalle.data['saldo_pendiente'], 60000)
        self.assertEqual(detalle.data['situacion'], 'Pago parcial')
        resumen = self.client.get('/api/finanzas/resumen/')
        self.assertEqual(resumen.data['facturado_acumulado'], 150000)
        self.assertEqual(resumen.data['cobrado_acumulado'], 90000)
        self.assertEqual(resumen.data['saldo_pendiente'], 60000)

    def test_no_permite_sobrepago(self):
        doc = self.crear_documento().data['id']
        self.assertEqual(self.crear_pago(doc, 151000).status_code, 400)
        self.assertEqual(PagoCliente.objects.count(), 0)

    def test_pago_idempotente(self):
        doc = self.crear_documento().data['id']
        token = uuid.uuid4()
        self.assertEqual(self.crear_pago(doc, 20000, token).status_code, 201)
        self.assertEqual(self.crear_pago(doc, 20000, token).status_code, 200)
        self.assertEqual(PagoCliente.objects.count(), 1)

    def test_no_se_puede_anular_con_abonos(self):
        doc = self.crear_documento().data['id']
        self.crear_pago(doc, 1000)
        self.assertEqual(self.client.post(f'/api/finanzas/documentos/{doc}/anular/').status_code, 400)
        self.assertEqual(DocumentoVenta.objects.get(pk=doc).estado, DocumentoVenta.VIGENTE)

    def test_documento_obra_de_otro_cliente_rechazado(self):
        hoy = date.today()
        r = self.client.post('/api/finanzas/documentos/', {
            'numero_referencia': 'OTRA-OBRA', 'tipo_documento': 'Factura',
            'id_cliente': self.otro_cliente.pk, 'id_obra': self.obra.pk,
            'concepto': 'Error controlado', 'fecha_emision': hoy.isoformat(),
            'fecha_vencimiento': hoy.isoformat(), 'monto_total': 1000,
        }, format='json')
        self.assertEqual(r.status_code, 400)

    def test_referencia_repetida_rechazada(self):
        self.assertEqual(self.crear_documento().status_code, 201)
        self.assertEqual(self.crear_documento(referencia='doc-fin-001').status_code, 400)

    def test_tecnico_no_lee_ni_registra_cobros(self):
        self.client.force_authenticate(user=self.tecnico)
        self.assertEqual(self.client.get('/api/finanzas/documentos/').status_code, 403)
        self.assertEqual(self.client.get('/api/finanzas/resumen/').status_code, 403)
        self.assertEqual(self.client.post('/api/finanzas/pagos/', {}, format='json').status_code, 403)

    def test_anonimo_no_ve_datos(self):
        self.client.force_authenticate(user=None)
        r = self.client.get('/api/finanzas/documentos/')
        self.assertIn(r.status_code, [401, 403])
