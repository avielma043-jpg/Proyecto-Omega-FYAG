"""Fase 5: alertas basadas en saldos reales, sin escrituras."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APITestCase

from compras.models import DocumentoCompra, PagoCompra, Proveedor
from core.models import Rol, Usuario
from finanzas.models import DocumentoVenta, PagoCliente
from obras.models import ClienteMandante


URL = '/api/finanzas/alertas-vencimientos/'


class AlertasVencimientoTests(APITestCase):
    def setUp(self):
        self.hoy = timezone.localdate()
        self.admin_rol = Rol.objects.create(nombre_rol=Rol.ADMIN_GENERAL)
        self.tecnico_rol = Rol.objects.create(nombre_rol=Rol.TECNICO)
        self.admin = Usuario.objects.create_user(
            username='alerta_admin', rut='11111111-1', password='test', rol=self.admin_rol)
        self.tecnico = Usuario.objects.create_user(
            username='alerta_tech', rut='22222222-2', password='test', rol=self.tecnico_rol)
        self.cliente = ClienteMandante.objects.create(
            rut='33333333-3', razon_social='Cliente Omega', giro='Servicios')
        self.proveedor = Proveedor.objects.create(
            rut='44444444-4', razon_social='Proveedor Omega', direccion='Prueba 123')
        self.client.force_authenticate(user=self.admin)
        self.venta_n = 0
        self.compra_n = 0

    def venta(self, dias, monto=10000, estado=DocumentoVenta.VIGENTE):
        self.venta_n += 1
        return DocumentoVenta.objects.create(
            id_cliente=self.cliente, numero_referencia=f'ALERTA-V-{self.venta_n}',
            tipo_documento='Factura', concepto='Servicio',
            fecha_emision=self.hoy - timedelta(days=60),
            fecha_vencimiento=self.hoy + timedelta(days=dias),
            monto_total=monto, estado=estado, creado_por=self.admin,
        )

    def compra(self, dias, monto=25000, tipo=DocumentoCompra.TIPO_FACTURA):
        self.compra_n += 1
        return DocumentoCompra.objects.create(
            id_proveedor=self.proveedor, tipo_documento=tipo,
            folio=f'ALERTA-C-{self.compra_n}', fecha_ingreso=self.hoy - timedelta(days=10),
            fecha_vencimiento=self.hoy + timedelta(days=dias) if dias is not None else None,
            total_final=monto,
        )

    def abono_cliente(self, venta, monto):
        return PagoCliente.objects.create(
            id_documento=venta, monto=monto, fecha_pago=self.hoy,
            medio_pago='Transferencia', registrado_por=self.admin)

    def abono_compra(self, doc, monto, estado='ACTIVO'):
        return PagoCompra.objects.create(
            documento=doc, monto=monto, tipo_pago='ABONO',
            fecha_pago=self.hoy, medio_pago='TRANSFERENCIA',
            registrado_por=self.admin, estado=estado)

    def test_01_sin_documentos(self):
        r = self.client.get(URL)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['cobrar']['cantidad'], 0)
        self.assertEqual(r.data['pagar']['cantidad'], 0)

    def test_02_no_autenticado_no_ve_finanzas(self):
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get(URL).status_code, [401, 403])

    def test_03_tecnico_no_ve_finanzas(self):
        self.client.force_authenticate(user=self.tecnico)
        self.assertEqual(self.client.get(URL).status_code, 403)

    def test_04_venta_vencida_y_proxima(self):
        self.venta(-2, 10000)
        self.venta(3, 20000)
        r = self.client.get(URL)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['cobrar']['cantidad'], 2)
        self.assertEqual(r.data['cobrar']['vencidos'], 1)
        self.assertEqual(r.data['cobrar']['proximos'], 1)
        self.assertEqual(r.data['cobrar']['saldo_total'], 30000)
        self.assertEqual(r.data['cobrar']['items'][0]['situacion'], 'VENCIDO')

    def test_05_venta_pagada_no_aparece(self):
        v = self.venta(-3, 10000)
        self.abono_cliente(v, 10000)
        r = self.client.get(URL)
        self.assertEqual(r.data['cobrar']['cantidad'], 0)

    def test_06_venta_anulada_no_aparece(self):
        self.venta(-1, 10000, estado=DocumentoVenta.ANULADO)
        r = self.client.get(URL)
        self.assertEqual(r.data['cobrar']['cantidad'], 0)

    def test_07_fuera_de_ventana_y_hoy(self):
        self.venta(20, 10000)
        self.venta(0, 8000)
        r = self.client.get(URL + '?dias=7')
        self.assertEqual(r.data['cobrar']['cantidad'], 1)
        self.assertEqual(r.data['cobrar']['hoy'], 1)
        self.assertEqual(r.data['cobrar']['saldo_total'], 8000)

    def test_08_compra_abonada_y_pago_anulado(self):
        doc = self.compra(-5, 25000)
        self.abono_compra(doc, 10000, 'ACTIVO')
        self.abono_compra(doc, 5000, 'ANULADO')
        r = self.client.get(URL)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data['pagar']['saldo_total'], 15000)
        self.assertEqual(r.data['pagar']['items'][0]['pagado'], 10000)
        self.assertEqual(r.data['pagar']['vencidos'], 1)

    def test_09_compras_sin_fecha_y_no_pagables(self):
        self.compra(None, 20000)
        self.compra(-3, 5000, tipo=DocumentoCompra.TIPO_NOTA_CREDITO)
        self.compra(-2, 10000, tipo=DocumentoCompra.TIPO_GUIA)
        r = self.client.get(URL)
        self.assertEqual(r.data['compras_sin_vencimiento']['cantidad'], 1)
        self.assertEqual(r.data['compras_sin_vencimiento']['saldo_total'], 20000)
        self.assertEqual(r.data['pagar']['cantidad'], 0)

    def test_10_dias_invalidos(self):
        for valor in ('-1', 'abc', '91', '1.5'):
            with self.subTest(valor=valor):
                self.assertEqual(self.client.get(URL + '?dias=' + valor).status_code, 400)
