from rest_framework.permissions import BasePermission
from core.models import Rol
from core.permissions import _tiene_rol


class CanManageFinanzas(BasePermission):
    message = 'Solo Administración y Gerencia pueden gestionar ventas y cobros.'

    def has_permission(self, request, view):
        return _tiene_rol(request, [Rol.ADMIN_GENERAL, Rol.ADMINISTRACION])
