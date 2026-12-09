"""API de ventas y cobranza interna. Los cálculos monetarios se realizan en el servidor."""
from django.db import transaction, IntegrityError
from django.db.models import BigIntegerField, Sum, Value, F
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated

from core.models import LogAuditoria
from .models import DocumentoVenta, PagoCliente
from .permissions import CanManageFinanzas
from .serializers import DocumentoVentaSerializer, PagoClienteSerializer


def _documentos_qs():
    return DocumentoVenta.objects.select_related('id_cliente', 'id_obra').annotate(
        pagado_calculado=Coalesce(Sum('pagos__monto'), Value(0), output_field=BigIntegerField())
    ).order_by('-fecha_emision', '-id')


def _auditar(usuario, tabla, tipo, nuevo, anterior=None):
    LogAuditoria.objects.create(
        usuario=usuario, tabla_afectada=tabla,
        tipo_operacion=tipo, valor_anterior=anterior, valor_nuevo=nuevo,
    )


class DocumentoVentaListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = DocumentoVentaSerializer
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    def get_queryset(self):
        # Se acota la lista por seguridad de la UI. En una segunda fase: paginación y filtros de fecha.
        return _documentos_qs()[:250]

    @transaction.atomic
    def perform_create(self, serializer):
        # Un mismo trabajo no puede tener dos documentos vigentes por error.
        obra = serializer.validated_data.get('id_obra')
        if obra is not None:
            from obras.models import Obra
            Obra.objects.select_for_update().get(pk=obra.pk)
            if DocumentoVenta.objects.filter(id_obra_id=obra.pk, estado=DocumentoVenta.VIGENTE).exists():
                raise ValidationError({'id_obra': 'Esta obra ya tiene un documento de venta vigente.'})
        doc = serializer.save(creado_por=self.request.user)
        _auditar(self.request.user, 'finanzas_documento_venta', LogAuditoria.OP_INSERT,
                 {'id': doc.pk, 'referencia': doc.numero_referencia, 'monto_total': doc.monto_total})


class DocumentoVentaDetailAPIView(generics.RetrieveAPIView):
    serializer_class = DocumentoVentaSerializer
    permission_classes = [IsAuthenticated, CanManageFinanzas]
    queryset = _documentos_qs()


class AnularDocumentoAPIView(APIView):
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    @transaction.atomic
    def post(self, request, pk):
        try:
            doc = DocumentoVenta.objects.select_for_update().get(pk=pk)
        except DocumentoVenta.DoesNotExist:
            raise ValidationError({'documento': 'Documento no encontrado.'})
        if doc.estado == DocumentoVenta.ANULADO:
            return Response({'mensaje': 'El documento ya estaba anulado.'})
        if doc.pagos.exists():
            raise ValidationError({'documento': 'No se puede anular un documento que tiene cobros registrados.'})
        antes = doc.estado
        doc.estado = DocumentoVenta.ANULADO
        doc.save(update_fields=['estado'])
        _auditar(request.user, 'finanzas_documento_venta', LogAuditoria.OP_UPDATE,
                 {'id': doc.pk, 'estado': doc.estado}, {'id': doc.pk, 'estado': antes})
        return Response({'mensaje': 'Documento anulado.', 'id': doc.pk})


class PagoClienteListCreateAPIView(generics.ListCreateAPIView):
    serializer_class = PagoClienteSerializer
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    def get_queryset(self):
        qs = PagoCliente.objects.select_related('id_documento').order_by('-fecha_pago', '-id')
        doc_id = self.request.query_params.get('id_documento', '').strip()
        if doc_id:
            if not doc_id.isdecimal() or int(doc_id) < 1:
                raise ValidationError({'id_documento': 'El documento debe ser un identificador positivo.'})
            qs = qs.filter(id_documento_id=int(doc_id))
        return qs[:250]

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        atributos = data.validated_data
        uuid = atributos['client_uuid']

        # Idempotencia: repetir la misma operación con UUID igual no crea pagos duplicados.
        existente = PagoCliente.objects.filter(client_uuid=uuid).first()
        if existente:
            if existente.id_documento_id != atributos['id_documento'].pk or existente.monto != atributos['monto']:
                raise ValidationError({'client_uuid': 'Ese identificador ya corresponde a otro pago.'})
            return Response(self.get_serializer(existente).data, status=status.HTTP_200_OK)

        doc = DocumentoVenta.objects.select_for_update().get(pk=atributos['id_documento'].pk)
        # Revisión tras obtener bloqueo, necesaria ante dos solicitudes simultáneas.
        existente = PagoCliente.objects.filter(client_uuid=uuid).first()
        if existente:
            if existente.id_documento_id != doc.pk or existente.monto != atributos['monto']:
                raise ValidationError({'client_uuid': 'Ese identificador ya corresponde a otro pago.'})
            return Response(self.get_serializer(existente).data, status=status.HTTP_200_OK)
        if doc.estado != DocumentoVenta.VIGENTE:
            raise ValidationError({'id_documento': 'No se pueden registrar abonos a un documento anulado.'})
        cobrado = int(doc.pagos.aggregate(monto=Sum('monto'))['monto'] or 0)
        saldo = doc.monto_total - cobrado
        if atributos['monto'] > saldo:
            raise ValidationError({'monto': f'El abono supera el saldo disponible de ${saldo:,.0f}.'.replace(',', '.')})
        try:
            with transaction.atomic():  # savepoint para que un UUID duplicado no rompa la transacción exterior
                pago = PagoCliente.objects.create(**atributos, registrado_por=request.user)
        except IntegrityError:
            # Respaldo ante repetición concurrente con el mismo UUID.
            existente = PagoCliente.objects.get(client_uuid=uuid)
            if existente.id_documento_id != doc.pk or existente.monto != atributos['monto']:
                raise ValidationError({'client_uuid': 'Ese identificador ya corresponde a otro pago.'})
            return Response(self.get_serializer(existente).data, status=status.HTTP_200_OK)
        _auditar(request.user, 'finanzas_pago_cliente', LogAuditoria.OP_INSERT,
                 {'id': pago.pk, 'documento': doc.pk, 'monto': pago.monto, 'medio': pago.medio_pago})
        return Response(self.get_serializer(pago).data, status=status.HTTP_201_CREATED)


class ResumenFinancieroAPIView(APIView):
    permission_classes = [IsAuthenticated, CanManageFinanzas]

    def get(self, request):
        docs = DocumentoVenta.objects.filter(estado=DocumentoVenta.VIGENTE)
        facturado = int(docs.aggregate(total=Sum('monto_total'))['total'] or 0)
        cobrado = int(PagoCliente.objects.filter(id_documento__estado=DocumentoVenta.VIGENTE).aggregate(total=Sum('monto'))['total'] or 0)
        documentos_vencidos = docs.filter(fecha_vencimiento__lt=timezone.localdate()).annotate(
            pagado=Coalesce(Sum('pagos__monto'), Value(0), output_field=BigIntegerField())
        ).filter(pagado__lt=F('monto_total'))
        monto_vencido = sum(int(d.monto_total - d.pagado) for d in documentos_vencidos)
        return Response({
            'facturado_acumulado': facturado,
            'cobrado_acumulado': cobrado,
            'saldo_pendiente': max(0, facturado - cobrado),
            'saldo_vencido': monto_vencido,
            'cantidad_documentos_vencidos': len(documentos_vencidos),
            'alcance': 'Registro interno. No emite documentos tributarios ni calcula utilidad neta.',
        })
