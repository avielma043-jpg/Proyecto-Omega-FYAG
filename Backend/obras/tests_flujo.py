"""Pruebas del flujo comercial, idempotencia, autorización e integridad."""
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from core.models import Rol
from .models import ClienteMandante, Obra, Presupuesto, SolicitudServicio


class FlujoSolicitudesTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        rol = Rol.objects.create(nombre_rol=Rol.ADMIN_GENERAL)
        self.gestor = get_user_model().objects.create_user(
            username='operador_flujo', rut='12345678-5', password='ClaveDePruebaLarga!', rol=rol,
        )
        self.s = SolicitudServicio.objects.create(
            nombre='Cliente Prueba', empresa='Empresa Ejemplo', email='ejemplo@example.org',
            telefono='+56911111111', comuna='Chillán', tipo_servicio='Visita técnica',
            descripcion='Se requiere revisión de cámara frigorífica.', acepta_contacto=True,
        )
        self.url = f'/api/obras/solicitudes/{self.s.pk}/'

    def post(self, action, data):
        return self.client.post(self.url + action + '/', data, format='json')

    def test_anonimo_no_puede_convertir_solicitud(self):
        respuesta = self.post('cliente', {'rut': '11111111-1', 'razon_social': 'Cliente A', 'giro': 'Servicios'})
        self.assertIn(respuesta.status_code, (401, 403))
        self.assertEqual(ClienteMandante.objects.count(), 0)

    def test_tecnico_no_puede_convertir(self):
        tecnico_rol = Rol.objects.create(nombre_rol=Rol.TECNICO)
        tecnico = get_user_model().objects.create_user(
            username='tecnico_flujo', rut='11111111-1', password='ClaveDePruebaLarga!', rol=tecnico_rol
        )
        self.client.force_authenticate(user=tecnico)
        respuesta = self.post('cliente', {'rut': '22222222-2', 'razon_social': 'Cliente B', 'giro': 'Servicios'})
        self.assertEqual(respuesta.status_code, 403)

    def test_flujo_crea_un_cliente_un_presupuesto_y_una_obra(self):
        self.client.force_authenticate(user=self.gestor)
        data_cliente = {'rut': '11111111-1', 'razon_social': 'Empresa Uno', 'giro': 'Agroindustria'}
        a = self.post('cliente', data_cliente)
        self.assertEqual(a.status_code, 201, a.data)
        self.assertEqual(self.post('cliente', data_cliente).status_code, 200)
        self.assertEqual(ClienteMandante.objects.count(), 1)

        monto = {'monto_total': 90000}
        b = self.post('presupuesto', monto)
        self.assertEqual(b.status_code, 201, b.data)
        self.assertEqual(self.post('presupuesto', monto).status_code, 200)
        self.assertEqual(Presupuesto.objects.count(), 1)
        self.assertEqual(b.data['presupuesto_estado'], 'Pendiente')

        sin_aprobar = self.post('obra', {'tipo_servicio': 'Mantención preventiva'})
        self.assertEqual(sin_aprobar.status_code, 400)
        self.assertEqual(Obra.objects.count(), 0)

        sin_evidencia = self.post('confirmar-presupuesto', {'confirmado_por_cliente': False, 'observacion': 'Sin confirmar'})
        self.assertEqual(sin_evidencia.status_code, 400)
        c = self.post('confirmar-presupuesto', {
            'confirmado_por_cliente': True, 'observacion': 'Cliente aceptó el presupuesto por correo.'
        })
        self.assertEqual(c.status_code, 201, c.data)
        self.assertEqual(c.data['presupuesto_estado'], 'Aprobado')

        d = self.post('obra', {'tipo_servicio': 'Mantención de cámara frigorífica'})
        self.assertEqual(d.status_code, 201, d.data)
        self.assertEqual(self.post('obra', {}).status_code, 200)
        self.assertEqual(Obra.objects.count(), 1)
        self.s.refresh_from_db()
        self.assertEqual(self.s.estado, 'Cerrada')
        self.assertEqual(self.s.id_obra.id_presupuesto_id, self.s.id_presupuesto_id)
        self.assertEqual(self.s.id_obra.id_cliente_id, self.s.id_cliente_id)

    def test_reutiliza_cliente_existente_y_no_cambia_de_cliente(self):
        cliente = ClienteMandante.objects.create(rut='99999999-9', razon_social='Existente', giro='Servicios')
        otro = ClienteMandante.objects.create(rut='88888888-8', razon_social='Otro', giro='Otros')
        self.client.force_authenticate(user=self.gestor)
        a = self.post('cliente', {'id_cliente': cliente.pk})
        self.assertEqual(a.status_code, 201)
        self.assertEqual(a.data['id_cliente'], cliente.pk)
        self.assertEqual(self.post('cliente', {'id_cliente': otro.pk}).status_code, 400)
        self.assertEqual(ClienteMandante.objects.count(), 2)

    def test_no_crea_presupuesto_sin_cliente(self):
        self.client.force_authenticate(user=self.gestor)
        r = self.post('presupuesto', {'monto_total': 25000})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(Presupuesto.objects.count(), 0)

    def test_no_crea_obra_con_presupuesto_rechazado(self):
        self.client.force_authenticate(user=self.gestor)
        self.post('cliente', {'rut':'22222222-2','razon_social':'A','giro':'Servicio'})
        self.post('presupuesto', {'monto_total': 40000})
        presupuesto = Presupuesto.objects.first()
        presupuesto.estado = Presupuesto.ESTADO_RECHAZADO
        presupuesto.save(update_fields=['estado'])
        self.assertEqual(self.post('obra', {}).status_code, 400)
        self.assertEqual(Obra.objects.count(), 0)

    def test_solicitud_descartada_no_avanza(self):
        self.client.force_authenticate(user=self.gestor)
        self.s.estado = 'Descartada'
        self.s.save(update_fields=['estado'])
        self.assertEqual(self.post('cliente', {'rut':'22222222-2','razon_social':'A','giro':'Servicio'}).status_code, 400)

    def test_reutiliza_rut_con_puntos(self):
        cliente = ClienteMandante.objects.create(rut='11.111.111-1', razon_social='Antiguo', giro='Servicios')
        self.client.force_authenticate(user=self.gestor)
        r = self.post('cliente', {'rut':'11111111-1','razon_social':'Nuevo','giro':'Industria'})
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data['id_cliente'], cliente.pk)
        self.assertEqual(ClienteMandante.objects.count(), 1)

    def test_cliente_no_puede_cambiarse_via_patch_de_solicitud(self):
        cliente = ClienteMandante.objects.create(rut='11111111-1', razon_social='A', giro='Servicios')
        self.client.force_authenticate(user=self.gestor)
        respuesta = self.client.patch(self.url, {'id_cliente': cliente.pk}, format='json')
        self.assertEqual(respuesta.status_code, 200)
        self.s.refresh_from_db()
        self.assertIsNone(self.s.id_cliente_id)
