"""Pruebas básicas de la API pública y del acceso restringido a solicitudes."""
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from core.models import Rol
from .models import SolicitudServicio


def payload():
    return {
        'nombre': 'Cliente Ejemplo',
        'empresa': 'Empresa de Prueba',
        'email': 'cliente@example.org',
        'telefono': '+56912345678',
        'comuna': 'Chillán',
        'tipo_servicio': 'Visita técnica',
        'descripcion': 'Revisión de una cámara frigorífica de prueba.',
        'acepta_contacto': True,
        'sitio_web': '',
    }


class SolicitudesPortalTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_envio_anonimo_registra_solicitud(self):
        respuesta = self.client.post('/api/obras/solicitudes/publicas/', payload(), format='json')
        self.assertEqual(respuesta.status_code, 201)
        self.assertEqual(SolicitudServicio.objects.count(), 1)
        self.assertEqual(respuesta.data['id'], SolicitudServicio.objects.first().pk)

    def test_no_permite_enviar_sin_consentimiento(self):
        datos = payload()
        datos['acepta_contacto'] = False
        respuesta = self.client.post('/api/obras/solicitudes/publicas/', datos, format='json')
        self.assertEqual(respuesta.status_code, 400)
        self.assertEqual(SolicitudServicio.objects.count(), 0)

    def test_listado_privado_requiere_sesion(self):
        respuesta = self.client.get('/api/obras/solicitudes/')
        self.assertIn(respuesta.status_code, [401, 403])

    def test_administrador_puede_gestionar_solicitud(self):
        rol = Rol.objects.create(nombre_rol=Rol.ADMIN_GENERAL)
        usuario = get_user_model().objects.create_user(
            username='gestor_pruebas', rut='12345678-5', rol=rol,
            password='ClaveDePruebaLarga!')
        solicitud = SolicitudServicio.objects.create(**{k: v for k, v in payload().items() if k != 'sitio_web'})
        self.client.force_authenticate(user=usuario)
        listado = self.client.get('/api/obras/solicitudes/')
        self.assertEqual(listado.status_code, 200)
        editada = self.client.patch(f'/api/obras/solicitudes/{solicitud.pk}/',
                                    {'estado':'En revisión','nota_interna':'Agendar llamada'}, format='json')
        self.assertEqual(editada.status_code, 200)
        solicitud.refresh_from_db()
        self.assertEqual(solicitud.estado, 'En revisión')
