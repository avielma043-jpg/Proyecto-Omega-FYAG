from django.urls import path
from .alertas_vencimiento_api import AlertasVencimientoAPIView
from .views import (DocumentoVentaListCreateAPIView, DocumentoVentaDetailAPIView,
                    AnularDocumentoAPIView, PagoClienteListCreateAPIView, ResumenFinancieroAPIView)

from .views_obras_cobro import ObrasPendientesCobroAPIView, RegistrarVentaDesdeObraAPIView

app_name = 'finanzas'
urlpatterns = [
    path('alertas-vencimientos/', AlertasVencimientoAPIView.as_view(), name='alertas_vencimientos'),
    path('obras-por-facturar/', ObrasPendientesCobroAPIView.as_view(), name='obras_por_facturar'),
    path('documentos/desde-obra/', RegistrarVentaDesdeObraAPIView.as_view(), name='registrar_venta_desde_obra'),
    path('documentos/', DocumentoVentaListCreateAPIView.as_view(), name='documentos'),
    path('documentos/<int:pk>/', DocumentoVentaDetailAPIView.as_view(), name='documento_detalle'),
    path('documentos/<int:pk>/anular/', AnularDocumentoAPIView.as_view(), name='documento_anular'),
    path('pagos/', PagoClienteListCreateAPIView.as_view(), name='pagos'),
    path('resumen/', ResumenFinancieroAPIView.as_view(), name='resumen'),
]
