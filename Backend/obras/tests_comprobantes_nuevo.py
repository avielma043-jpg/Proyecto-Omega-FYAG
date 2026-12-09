"""Pruebas de almacenamiento privado, acceso y carga de comprobantes."""
from datetime import date
from pathlib import Path
import tempfile
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from core.models import Rol, LogAuditoria
from .models import ClienteMandante, Obra, GastoObra


class ComprobantesPrivadosTests(TransactionTestCase):
    def setUp(self):
        super().setUp()
        r_tec = Rol.objects.create(nombre_rol=Rol.TECNICO)
        r_admin = Rol.objects.create(nombre_rol=Rol.ADMINISTRACION)
        r_super = Rol.objects.create(nombre_rol=Rol.SUPERVISOR)
        User = get_user_model()
        self.tecnico = User.objects.create_user(username='comp_tec', rut='13000000-1', password='pwd', rol=r_tec)
        self.otro = User.objects.create_user(username='comp_otro', rut='13000000-2', password='pwd', rol=r_tec)
        self.admin = User.objects.create_user(username='comp_admin', rut='13000000-3', password='pwd', rol=r_admin)
        self.supervisor = User.objects.create_user(username='comp_sup', rut='13000000-4', password='pwd', rol=r_super)
        self.cliente = ClienteMandante.objects.create(rut='13000000-5', razon_social='Empresa Comprobantes', giro='Servicio')
        self.obra = Obra.objects.create(id_cliente=self.cliente, tipo_servicio='Prueba', id_tecnico=self.tecnico)
        self.otra_obra = Obra.objects.create(id_cliente=self.cliente, tipo_servicio='Obra ajena', id_tecnico=self.otro)

        # TransactionTestCase no mantiene una transaccion SQL abierta
        # a traves de varias peticiones/respuestas de descarga.
        self.tempdir = tempfile.TemporaryDirectory()
        self.addCleanup(self.tempdir.cleanup)
        storage = GastoObra._meta.get_field('comprobante_archivo').storage
        # FileSystemStorage usa propiedades cacheadas que se ajustan solo en tests.
        self.patches = [patch.object(storage, 'location', self.tempdir.name),
                        patch.object(storage, 'base_location', self.tempdir.name)]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)
        self.client = APIClient()
        self.client.force_authenticate(user=self.tecnico)
        self.gasto = GastoObra.objects.create(
            obra=self.obra, registrado_por=self.tecnico, categoria='FLETE',
            descripcion='Viaje de prueba', monto=5000, fecha_gasto=date(2026, 12, 8)
        )
        self.url = f'/api/obras/gastos/{self.gasto.pk}/comprobante/'

    def foto(self):
        return SimpleUploadedFile('boleta.jpg', b'\xff\xd8\xff\xe0' + b'datos de prueba', content_type='image/jpeg')

    def adjuntar(self, archivo=None):
        return self.client.post(self.url, {'comprobante': archivo or self.foto()}, format='multipart')

    def test_upload_and_private_download(self):
        r = self.adjuntar()
        self.assertEqual(r.status_code, 201, r.data)
        self.gasto.refresh_from_db()
        self.assertTrue(self.gasto.comprobante_archivo)
        self.assertTrue(Path(self.gasto.comprobante_archivo.path).is_file())
        self.assertIn('gastos/', self.gasto.comprobante_archivo.name)
        with self.assertRaises(ValueError):
            _ = self.gasto.comprobante_archivo.url
        lista = self.client.get(f'/api/obras/obras/{self.obra.pk}/gastos/')
        self.assertTrue(lista.data[0]['tiene_comprobante_archivo'])
        resp = self.client.get(self.url)
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp['Cache-Control'], 'private, no-store')
        self.assertEqual(resp['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(b''.join(resp.streaming_content), b'\xff\xd8\xff\xe0datos de prueba')
        self.assertTrue(LogAuditoria.objects.filter(tabla_afectada='obras_gasto_comprobante').exists())

    def test_tech_cannot_read_other_persons_document(self):
        self.assertEqual(self.adjuntar().status_code, 201)
        self.client.force_authenticate(user=self.otro)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertIn(self.client.post(self.url, {'comprobante': self.foto()}, format='multipart').status_code, (403, 404))

    def test_admin_and_supervisor_can_download_without_seeing_private_url(self):
        self.assertEqual(self.adjuntar().status_code, 201)
        for usuario in (self.admin, self.supervisor):
            self.client.force_authenticate(user=usuario)
            respuesta = self.client.get(self.url)
            self.assertEqual(respuesta.status_code, 200)
            respuesta.close()

    def test_anonymous_cannot_download(self):
        self.assertEqual(self.adjuntar().status_code, 201)
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get(self.url).status_code, (401, 403))

    def test_reject_invalid_signature_and_extension(self):
        bad = SimpleUploadedFile('boleta.pdf', b'No es realmente un PDF', content_type='application/pdf')
        self.assertEqual(self.adjuntar(bad).status_code, 400)
        svg = SimpleUploadedFile('imagen.svg', b'<svg></svg>', content_type='image/svg+xml')
        self.assertEqual(self.adjuntar(svg).status_code, 400)
        self.assertFalse(GastoObra.objects.get(pk=self.gasto.pk).comprobante_archivo)

    def test_reject_oversize(self):
        grande = SimpleUploadedFile('boleta.jpg', b'\xff\xd8\xff' + b'A' * (5 * 1024 * 1024), content_type='image/jpeg')
        self.assertEqual(self.adjuntar(grande).status_code, 400)

    def test_retry_does_not_replace_or_duplicate(self):
        self.assertEqual(self.adjuntar().status_code, 201)
        nombre = GastoObra.objects.get(pk=self.gasto.pk).comprobante_archivo.name
        self.assertEqual(self.adjuntar().status_code, 200)
        self.assertEqual(GastoObra.objects.get(pk=self.gasto.pk).comprobante_archivo.name, nombre)
        self.assertEqual(LogAuditoria.objects.filter(tabla_afectada='obras_gasto_comprobante').count(), 1)

    def test_approved_expense_rejects_upload(self):
        self.gasto.estado_aprobacion = GastoObra.APROBADO
        self.gasto.save(update_fields=['estado_aprobacion'])
        self.assertEqual(self.adjuntar().status_code, 400)

    def test_user_cannot_upload_to_someone_elses_expense(self):
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.adjuntar().status_code, 403)

    def test_legacy_link_survives_without_new_file(self):
        self.gasto.ruta_comprobante = 'https://ejemplo.cl/boleta-antigua.jpg'
        self.gasto.save(update_fields=['ruta_comprobante'])
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.gasto.refresh_from_db()
        self.assertEqual(self.gasto.ruta_comprobante, 'https://ejemplo.cl/boleta-antigua.jpg')
