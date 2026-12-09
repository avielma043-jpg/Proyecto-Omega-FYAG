"""Pruebas del cotizador sin activar la aprobación automática ni CuentaObra."""
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from core.models import Rol
from .models import ClienteMandante, Presupuesto, DetallePresupuesto


class CotizadorSeguroTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        rol = Rol.objects.create(nombre_rol=Rol.ADMIN_GENERAL)
        admin = get_user_model().objects.create_user(username='cotizador_admin', rut='12345678-5', password='UnaClaveDePrueba123!', rol=rol)
        self.client.force_authenticate(user=admin)
        c = ClienteMandante.objects.create(rut='11111111-1', razon_social='Pruebas Cotizador', giro='Servicios')
        self.presupuesto = Presupuesto.objects.create(id_cliente=c, monto_total=119000)
        self.base = f'/api/obras/presupuestos/{self.presupuesto.pk}/'

    def test_legacy_monto_se_conserva_al_agregar_partidas(self):
        r = self.client.post(self.base+'detalles/', dict(tipo_item='MANO_OBRA', descripcion='Instalación', cantidad='2.00', costo_unitario_estimado=15000), format='json')
        self.assertEqual(r.status_code, 201, r.data)
        self.presupuesto.refresh_from_db()
        self.assertEqual(self.presupuesto.monto_total, 119000)
        self.assertEqual(self.presupuesto.costo_teorico_total, 30000)
        self.assertEqual(DetallePresupuesto.objects.count(), 1)

    def test_simular_no_modifica_monto_y_aplicar_si(self):
        self.client.post(self.base+'detalles/', dict(tipo_item='MANO_OBRA', descripcion='Instalación', cantidad='2.00', costo_unitario_estimado=15000), format='json')
        s = self.client.post(self.base+'sugerir-precio/', {'margen_objetivo':'30', 'imprevistos':'5', 'aplicar':False}, format='json')
        self.assertEqual(s.status_code, 200, s.data)
        self.presupuesto.refresh_from_db()
        self.assertEqual(self.presupuesto.monto_total, 119000)
        r = self.client.post(self.base+'sugerir-precio/', {'margen_objetivo':'30', 'imprevistos':'5', 'aplicar':True}, format='json')
        self.assertEqual(r.status_code, 200, r.data)
        self.presupuesto.refresh_from_db()
        self.assertEqual(self.presupuesto.monto_total, r.data['monto_total_bruto'])
        self.assertGreater(self.presupuesto.precio_venta_neto, 0)

    def test_aprobado_inmutable(self):
        self.presupuesto.estado = Presupuesto.ESTADO_APROBADO
        self.presupuesto.save(update_fields=['estado'])
        r = self.client.post(self.base+'detalles/', dict(tipo_item='MANO_OBRA', descripcion='Instalación', cantidad='1', costo_unitario_estimado=15000), format='json')
        self.assertEqual(r.status_code, 400)
        self.assertEqual(DetallePresupuesto.objects.count(), 0)

    def test_tecnico_sin_permiso(self):
        tecnico = Rol.objects.create(nombre_rol=Rol.TECNICO)
        user = get_user_model().objects.create_user(username='cotizador_tecnico', rut='11111111-1', password='OtraClaveDePrueba123!', rol=tecnico)
        self.client.force_authenticate(user=user)
        self.assertEqual(self.client.get(self.base+'cotizador/').status_code, 403)
