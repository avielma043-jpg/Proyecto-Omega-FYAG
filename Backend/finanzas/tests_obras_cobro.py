"""Pruebas de la conexión Obras → documento de venta. Requieren base temporal Django."""
from datetime import date, timedelta
from django.test import TestCase
from rest_framework.test import APIClient

from core.models import Rol, Usuario
from obras.models import ClienteMandante, Obra, Presupuesto
from .models import DocumentoVenta


class ObraCobranzaTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        a = Rol.objects.create(nombre_rol=Rol.ADMINISTRACION)
        t = Rol.objects.create(nombre_rol=Rol.TECNICO)
        cls.administrador = Usuario.objects.create_user(
            username='cobro_admin', password='ClaveDePrueba123!', rut='11000000-1', rol=a)
        cls.tecnico = Usuario.objects.create_user(
            username='cobro_tecnico', password='ClaveDePrueba123!', rut='11000000-2', rol=t)
        cls.cliente = ClienteMandante.objects.create(rut='11000000-3', razon_social='Cliente Test', giro='Prueba')
        cls.presupuesto = Presupuesto.objects.create(id_cliente=cls.cliente, estado=Presupuesto.ESTADO_APROBADO, monto_total=150000)
        cls.obra = Obra.objects.create(id_cliente=cls.cliente, id_presupuesto=cls.presupuesto,
                                      tipo_servicio='Mantención', estado=Obra.ESTADO_FINALIZADA)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.administrador)

    def payload(self, obra=None, referencia='INT-OBRA-TEST'):
        hoy = date.today()
        return {
            'id_obra': (obra or self.obra).pk,
            'numero_referencia': referencia,
            'tipo_documento': 'Otro',
            'monto_total': 150000,
            'fecha_emision': hoy.isoformat(),
            'fecha_vencimiento': (hoy + timedelta(days=30)).isoformat(),
        }

    def test_obras_finalizadas_aparecen_pendientes(self):
        r = self.client.get('/api/finanzas/obras-por-facturar/')
        self.assertEqual(r.status_code, 200, getattr(r, 'data', None))
        self.assertEqual(r.data['results'][0]['situacion'], 'Pendiente de facturación')
        self.assertEqual(r.data['results'][0]['monto_presupuesto'], 150000)

    def test_creacion_desde_obra_y_reintento_idempotente(self):
        primero = self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(), format='json')
        self.assertEqual(primero.status_code, 201, primero.data)
        doc = DocumentoVenta.objects.get(id=primero.data['documento']['id'])
        self.assertEqual(doc.id_cliente_id, self.cliente.pk)
        self.assertEqual(doc.id_obra_id, self.obra.pk)
        self.assertEqual(doc.monto_total, 150000)
        segundo = self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(referencia='REF-DISTINTA'), format='json')
        self.assertEqual(segundo.status_code, 200, segundo.data)
        self.assertTrue(segundo.data['ya_existia'])
        self.assertEqual(DocumentoVenta.objects.filter(estado=DocumentoVenta.VIGENTE).count(), 1)
        listado = self.client.get('/api/finanzas/obras-por-facturar/')
        self.assertEqual(listado.data['results'][0]['situacion'], 'Registrada')

    def test_no_factura_obra_sin_finalizar(self):
        obra = Obra.objects.create(id_cliente=self.cliente, id_presupuesto=self.presupuesto,
                                  tipo_servicio='Servicio activo', estado=Obra.ESTADO_PROCESO)
        r = self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(obra=obra), format='json')
        self.assertEqual(r.status_code, 400, r.data)

    def test_no_factura_sin_aprobacion(self):
        presupuesto = Presupuesto.objects.create(id_cliente=self.cliente, estado=Presupuesto.ESTADO_PENDIENTE, monto_total=150000)
        obra = Obra.objects.create(id_cliente=self.cliente, id_presupuesto=presupuesto,
                                  tipo_servicio='Sin aprobar', estado=Obra.ESTADO_FINALIZADA)
        r = self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(obra=obra), format='json')
        self.assertEqual(r.status_code, 400, r.data)

    def test_vista_normal_no_duplicara_documento_obra(self):
        r = self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(), format='json')
        self.assertEqual(r.status_code, 201, r.data)
        r2 = self.client.post('/api/finanzas/documentos/', {
            'id_cliente': self.cliente.pk, 'id_obra': self.obra.pk,
            'numero_referencia': 'SEGUNDA-VTA', 'tipo_documento': 'Otro',
            'concepto': 'Intento duplicado', 'monto_total': 150000,
            'fecha_emision': date.today().isoformat(),
            'fecha_vencimiento': date.today().isoformat(),
        }, format='json')
        self.assertEqual(r2.status_code, 400, r2.data)

    def test_solo_personal_finanzas(self):
        self.client.force_authenticate(user=self.tecnico)
        self.assertEqual(self.client.get('/api/finanzas/obras-por-facturar/').status_code, 403)
        self.assertEqual(self.client.post('/api/finanzas/documentos/desde-obra/', self.payload(), format='json').status_code, 403)
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get('/api/finanzas/obras-por-facturar/').status_code, [401, 403])
