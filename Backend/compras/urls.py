"""
Rutas del módulo de Compras.
"""
from django.urls import path
from .pagos_compra_api import PagosDocumentoCompraAPIView, AnularPagoCompraAPIView, ComprobantePagoCompraAPIView, VencimientoCompraAPIView
from .views import ProveedorListCreateAPIView, DocumentoCompraListCreateAPIView, ContactoProveedorListCreateAPIView, ContactoProveedorDetailAPIView

app_name = 'compras'

urlpatterns = [
    path('proveedores/', ProveedorListCreateAPIView.as_view(), name='proveedores_list_create'),
    path('documentos/', DocumentoCompraListCreateAPIView.as_view(), name='documentos_list_create'),
    path('documentos/<int:documento_id>/pagos/', PagosDocumentoCompraAPIView.as_view(), name='pagos_compras'),
    path('documentos/<int:documento_id>/vencimiento/', VencimientoCompraAPIView.as_view(), name='vencimiento_compra'),
    path('pagos/<int:pago_id>/anular/', AnularPagoCompraAPIView.as_view(), name='anular_pago_compra'),
    path('pagos/<int:pago_id>/comprobante/', ComprobantePagoCompraAPIView.as_view(), name='recibo_pago_compra'),
    path('contactos/', ContactoProveedorListCreateAPIView.as_view(), name='contacto_proveedor_list_create'),
    path('contactos/<int:pk>/', ContactoProveedorDetailAPIView.as_view(), name='contacto_proveedor_detail'),
]