"""Pruebas de regresión para pagos de compras independientes de cobranza de obras."""
from datetime import timedelta
from uuid import uuid4
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from core.models import Rol, Usuario, LogAuditoria
from compras.models import Proveedor, DocumentoCompra, PagoCompra


class PagosCompraTests(TestCase):
    def setUp(self):
        rol_admin = Rol.objects.create(nombre_rol=Rol.ADMINISTRACION)
        rol_bodega = Rol.objects.create(nombre_rol=Rol.BODEGA)
        rol_tecnico = Rol.objects.create(nombre_rol=Rol.TECNICO)
        self.admin = Usuario.objects.create_user(username='admin-pagos', rut='4411111-1', password='demo123', rol=rol_admin)
        self.bodega = Usuario.objects.create_user(username='bodega-pagos', rut='4422222-2', password='demo123', rol=rol_bodega)
        self.tecnico = Usuario.objects.create_user(username='tecnico-pagos', rut='4433333-3', password='demo123', rol=rol_tecnico)
        self.proveedor = Proveedor.objects.create(rut='99999999-9', razon_social='Proveedor Prueba', direccion='Chile')
        self.documento = DocumentoCompra.objects.create(id_proveedor=self.proveedor, tipo_documento='Factura', folio='FAC-1', fecha_ingreso=timezone.localdate(), total_final=100000, total_neto=84034, iva=15966)
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.url = f'/api/compras/documentos/{self.documento.id}/pagos/'

    def payload(self, *, monto=30000, tipo='ABONO', uid=None):
        return {'client_uuid':str(uid or uuid4()), 'tipo_pago':tipo, 'monto':monto,
                'fecha_pago':timezone.localdate().isoformat(), 'medio_pago':'TRANSFERENCIA', 'referencia_comprobante':'TRX-123'}

    def test_resumen_sin_pagos(self):
        r = self.client.get(self.url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['saldo_pendiente'], 100000)
        self.assertEqual(r.data['estado_pago'], 'PENDIENTE')

    def test_abono_parcial_y_pago_total(self):
        p1 = self.client.post(self.url, self.payload(), format='json')
        self.assertEqual(p1.status_code, 201)
        self.assertEqual(p1.data['saldo_pendiente'], 70000)
        self.assertEqual(p1.data['estado_pago'], 'ABONADA')
        p2 = self.client.post(self.url, self.payload(monto=70000, tipo='PAGO_TOTAL'), format='json')
        self.assertEqual(p2.status_code, 201)
        self.assertEqual(p2.data['saldo_pendiente'], 0)
        self.assertEqual(p2.data['estado_pago'], 'PAGADA')
        self.documento.refresh_from_db()
        self.assertEqual(self.documento.estado_pago, 'PAGADA')
        self.assertEqual(PagoCompra.objects.count(), 2)

    def test_rechaza_sobrepago_y_monto_negativo(self):
        self.assertEqual(self.client.post(self.url, self.payload(monto=100001), format='json').status_code, 400)
        self.assertEqual(self.client.post(self.url, self.payload(monto=-1), format='json').status_code, 400)
        self.assertFalse(PagoCompra.objects.exists())

    def test_pago_total_debe_cubrir_saldo(self):
        r = self.client.post(self.url, self.payload(monto=50000, tipo='PAGO_TOTAL'), format='json')
        self.assertEqual(r.status_code, 400)
        self.assertFalse(PagoCompra.objects.exists())

    def test_reintento_idempotente_y_clave_reutilizada(self):
        uid = uuid4()
        payload = self.payload(uid=uid)
        r1 = self.client.post(self.url, payload, format='json')
        r2 = self.client.post(self.url, payload, format='json')
        self.assertEqual(r1.status_code, 201)
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.data['reintento'])
        self.assertEqual(PagoCompra.objects.count(), 1)
        self.assertEqual(self.client.post(self.url, self.payload(uid=uid, monto=20000), format='json').status_code, 400)

    def test_anulacion_restituye_saldo_y_audita(self):
        r = self.client.post(self.url, self.payload(), format='json')
        pago_id = r.data['pago']['id']
        r2 = self.client.post(f'/api/compras/pagos/{pago_id}/anular/', {'motivo_anulacion':'Transferencia no concretada'}, format='json')
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.data['saldo_pendiente'], 100000)
        pago = PagoCompra.objects.get(pk=pago_id)
        self.assertEqual(pago.estado, 'ANULADO')
        self.assertTrue(LogAuditoria.objects.filter(tabla_afectada='compras_pago', tipo_operacion=LogAuditoria.OP_REVERSA).exists())
        self.assertEqual(self.client.post(f'/api/compras/pagos/{pago_id}/anular/', {'motivo_anulacion':'Otra anulación'}, format='json').status_code, 400)

    def test_bodega_lee_pero_no_crea_ni_anula(self):
        pago_id = self.client.post(self.url, self.payload(), format='json').data['pago']['id']
        self.client.force_authenticate(self.bodega)
        self.assertEqual(self.client.get(self.url).status_code, 200)
        self.assertEqual(self.client.post(self.url, self.payload(), format='json').status_code, 403)
        self.assertEqual(self.client.post(f'/api/compras/pagos/{pago_id}/anular/', {'motivo_anulacion':'No autorizado'}, format='json').status_code, 403)

    def test_tecnico_no_ve_pagos(self):
        self.client.force_authenticate(self.tecnico)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.client.post(self.url, self.payload(), format='json').status_code, 403)

    def test_recibo_pdf_descargable_solo_autorizados(self):
        pago_id = self.client.post(self.url, self.payload(), format='json').data['pago']['id']
        url = f'/api/compras/pagos/{pago_id}/comprobante/'
        r = self.client.get(url)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r['Content-Type'], 'application/pdf')
        self.assertTrue(bytes(r.content).startswith(b'%PDF'))
        self.client.force_authenticate(self.tecnico)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_vencimiento_y_no_altera_finanzas(self):
        ayer = (timezone.localdate() - timedelta(days=1)).isoformat()
        r = self.client.patch(f'/api/compras/documentos/{self.documento.id}/vencimiento/', {'fecha_vencimiento':ayer}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data['esta_vencido'])
        self.assertFalse(PagoCompra.objects.exists())
        self.documento.refresh_from_db()
        self.assertEqual(self.documento.total_final, 100000)
