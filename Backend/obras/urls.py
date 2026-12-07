"""
Rutas del módulo de Obras y Terreno.
"""
from django.urls import path
from .views import (
    ClienteMandanteListCreateAPIView,
    PresupuestoListCreateAPIView,
    ObraListCreateAPIView,
    ObraDetailAPIView,
    HojaServicioListCreateAPIView,
    HorasTrabajadasListCreateAPIView,
    ContactoClienteListCreateAPIView, 
    ContactoClienteDetailAPIView,
    PresupuestoDetailAPIView
)

from core.views_lookups import ClientesLookupAPIView
from .views_solicitudes import SolicitudPublicaAPIView, SolicitudListaAPIView, SolicitudDetalleAPIView
from .views_flujo_solicitud import VincularClienteAPIView, CrearPresupuestoSolicitudAPIView, AprobarPresupuestoSolicitudAPIView, CrearObraSolicitudAPIView

app_name = 'obras'

urlpatterns = [
    path('solicitudes/publicas/', SolicitudPublicaAPIView.as_view(), name='solicitud_publica'),
    path('solicitudes/', SolicitudListaAPIView.as_view(), name='solicitudes_lista'),
    path('solicitudes/<int:pk>/', SolicitudDetalleAPIView.as_view(), name='solicitud_detalle'),
    path('solicitudes/<int:pk>/cliente/', VincularClienteAPIView.as_view(), name='solicitud_cliente'),
    path('solicitudes/<int:pk>/presupuesto/', CrearPresupuestoSolicitudAPIView.as_view(), name='solicitud_presupuesto'),
    path('solicitudes/<int:pk>/confirmar-presupuesto/', AprobarPresupuestoSolicitudAPIView.as_view(), name='solicitud_aprobar_presupuesto'),
    path('solicitudes/<int:pk>/obra/', CrearObraSolicitudAPIView.as_view(), name='solicitud_obra'),
    path('clientes/', ClienteMandanteListCreateAPIView.as_view(), name='clientes_list_create'),
    path('presupuestos/', PresupuestoListCreateAPIView.as_view(), name='presupuestos_list_create'),
    
    path('obras/', ObraListCreateAPIView.as_view(), name='obras_list_create'),
    path('obras/<int:pk>/', ObraDetailAPIView.as_view(), name='obras_detail'),
    
    path('hojas-servicio/', HojaServicioListCreateAPIView.as_view(), name='hojas_servicio_list_create'),
    path('horas-trabajadas/', HorasTrabajadasListCreateAPIView.as_view(), name='horas_trabajadas_list_create'),
    path('contactos-cliente/', ContactoClienteListCreateAPIView.as_view(), name='contacto_cliente_list_create'),
    path('contactos-cliente/<int:pk>/', ContactoClienteDetailAPIView.as_view(), name='contacto_cliente_detail'),
    path('presupuestos/<int:pk>/', PresupuestoDetailAPIView.as_view(), name='presupuesto_detail'),
    path('lookups/clientes/', ClientesLookupAPIView.as_view(), name='lookup_clientes'),
]