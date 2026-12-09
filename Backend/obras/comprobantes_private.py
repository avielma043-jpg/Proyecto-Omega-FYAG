"""Storage privado para comprobantes de gasto (sin URL pública)."""
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.core.files.storage import FileSystemStorage
from django.utils.deconstruct import deconstructible
from rest_framework.exceptions import ValidationError

MAX_COMPROBANTE_BYTES = 5 * 1024 * 1024
EXTENSIONES = {'.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp', '.pdf': 'pdf'}


@deconstructible
class PrivateGastoStorage(FileSystemStorage):
    """Directorio fuera de MEDIA_ROOT/STATIC_ROOT, servido solo por vista autenticada."""

    def __init__(self):
        super().__init__(location=str(Path(settings.BASE_DIR) / 'private_uploads'), base_url=None)

    def url(self, name):
        raise ValueError('Los comprobantes privados no tienen URL pública.')


def nombre_comprobante(instance, filename):
    ext = Path(filename).suffix.lower()
    if ext not in EXTENSIONES:
        raise ValueError('Extensión no permitida.')
    return f'gastos/{uuid4().hex}{ext}'


def validar_archivo_comprobante(archivo):
    if archivo is None:
        raise ValidationError({'comprobante': 'Selecciona un archivo.'})
    if not 0 < archivo.size <= MAX_COMPROBANTE_BYTES:
        raise ValidationError({'comprobante': 'El archivo debe tener entre 1 byte y 5 MB.'})
    ext = Path(archivo.name).suffix.lower()
    if ext not in EXTENSIONES:
        raise ValidationError({'comprobante': 'Formato permitido: JPG, PNG, WebP o PDF.'})
    cabecera = archivo.read(16)
    archivo.seek(0)
    tipo = (
        'jpeg' if cabecera.startswith(b'\xff\xd8\xff') else
        'png' if cabecera.startswith(b'\x89PNG\r\n\x1a\n') else
        'webp' if cabecera[:4] == b'RIFF' and cabecera[8:12] == b'WEBP' else
        'pdf' if cabecera.startswith(b'%PDF-') else None
    )
    if tipo != EXTENSIONES[ext]:
        raise ValidationError({'comprobante': 'El contenido del archivo no corresponde a JPG, PNG, WebP o PDF.'})
    return tipo
