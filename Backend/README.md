# Backend de Proyecto Omega (Django)

**Documentación actualizada:** consulta [README principal](../README.md) para instalación en Windows, PostgreSQL, roles, creación del administrador y carga de datos de prueba.

- Servidor de desarrollo: `http://127.0.0.1:8001`.
- Las API tienen prefijo `/api/`, `/api/logistica/`, `/api/compras/`, `/api/obras/` y `/api/reportes/`.
- Configuración privada: copia `.env.example` a `.env` y completa los valores en tu máquina. **Nunca publiques `.env`.**
- Preparación: `python manage.py migrate` y `python manage.py bootstrap_omega`.
- Cuenta administrativa nueva: `python manage.py bootstrap_omega --admin-username NUEVO_USUARIO --admin-rut TU_RUT` (contraseña interactiva).
- Carga demostrativa optativa: `python manage.py seed_demo --confirm` **solo para DB local de pruebas**. No crea movimientos Cardex ni stock artificial.

La interfaz de Obras y el funcionamiento offline aún requieren ampliaciones. Este README sustituye documentación anterior que describía componentes todavía no conectados.
