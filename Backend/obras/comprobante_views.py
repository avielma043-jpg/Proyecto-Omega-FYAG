"""API privada de adjuntos a gastos (foto o PDF). Solo archivos, sin rutas públicas."""
from pathlib import Path

from django.db import transaction
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.models import Rol, LogAuditoria
from .comprobantes_private import validar_archivo_comprobante
from .models import GastoObra, Obra
from .permissions import CanManageTerreno


class GastoComprobanteAPIView(APIView):
    permission_classes = [CanManageTerreno]
    parser_classes = [MultiPartParser, FormParser]

    def get_gasto(self, request, pk):
        gasto = get_object_or_404(GastoObra.objects.select_related('obra', 'registrado_por'), pk=pk)
        usuario = request.user
        if not usuario.is_superuser and usuario.rol and usuario.rol.nombre_rol == Rol.TECNICO:
            if gasto.registrado_por_id != usuario.pk or gasto.obra.id_tecnico_id != usuario.pk:
                raise Http404
        return gasto

    def get(self, request, pk):
        gasto = self.get_gasto(request, pk)
        if not gasto.comprobante_archivo:
            raise Http404('Gasto sin archivo adjunto.')
        try:
            f = gasto.comprobante_archivo.open('rb')
        except (OSError, FileNotFoundError):
            raise Http404('El comprobante no está disponible.')
        extension = Path(gasto.comprobante_archivo.name).suffix.lower()
        nombre_descarga = f'comprobante-gasto-{gasto.id}{extension}'
        respuesta = FileResponse(f, as_attachment=True, filename=nombre_descarga)
        respuesta['Cache-Control'] = 'private, no-store'
        respuesta['X-Content-Type-Options'] = 'nosniff'
        return respuesta

    def post(self, request, pk):
        # Se puede adjuntar a un gasto ya registrado sin re-crear ni cobrar nada.
        archivo = request.FILES.get('comprobante')
        validar_archivo_comprobante(archivo)
        nombre_creado = None
        almacenamiento = None
        try:
            with transaction.atomic():
                gasto = get_object_or_404(
                    GastoObra.objects.select_for_update().select_related('obra', 'registrado_por'), pk=pk
                )
                usuario = request.user
                if gasto.registrado_por_id != usuario.pk:
                    raise PermissionDenied('Solo quien registró el gasto puede adjuntar su comprobante.')
                if not usuario.is_superuser and usuario.rol and usuario.rol.nombre_rol == Rol.TECNICO:
                    if gasto.obra.id_tecnico_id != usuario.pk:
                        raise PermissionDenied('Esta obra no está asignada a tu cuenta.')
                if gasto.estado_aprobacion != GastoObra.PENDIENTE:
                    raise ValidationError({'comprobante': 'El gasto ya fue revisado; no admite nuevos adjuntos.'})
                if gasto.obra.estado == Obra.ESTADO_CANCELADA:
                    raise ValidationError({'comprobante': 'La obra está cancelada.'})
                if gasto.comprobante_archivo:
                    # Reintento de red: si ya quedó guardado, no generar duplicados.
                    return Response({'gasto_id': gasto.id, 'tiene_comprobante_archivo': True,
                                     'mensaje': 'El gasto ya tiene un comprobante.'}, status=200)
                gasto.comprobante_archivo.save(archivo.name, archivo, save=False)
                nombre_creado = gasto.comprobante_archivo.name
                almacenamiento = gasto.comprobante_archivo.storage
                gasto.save(update_fields=['comprobante_archivo'])
                LogAuditoria.objects.create(
                    usuario=usuario, tabla_afectada='obras_gasto_comprobante',
                    tipo_operacion=LogAuditoria.OP_INSERT, valor_anterior=None,
                    valor_nuevo={'id_gasto': gasto.id, 'id_obra': gasto.obra_id, 'tiene_archivo': True},
                )
        except Exception:
            # El sistema de archivos no participa en el rollback SQL: evitar huérfanos.
            if nombre_creado and almacenamiento:
                almacenamiento.delete(nombre_creado)
            raise
        return Response({'gasto_id': gasto.id, 'tiene_comprobante_archivo': True,
                         'mensaje': 'Comprobante adjuntado.'}, status=201)
