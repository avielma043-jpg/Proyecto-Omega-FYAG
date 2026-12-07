# Proyecto Omega — Portal público y solicitudes FYAG

## Alcance de este paquete

Actualización diseñada sobre la rama `main`, commit base `65c3a36`.

- Página de presentación pública en `/` basada en la web de la empresa `https://frioyagroindustria.cl`.
- Formulario público en `/solicitar` que guarda datos en PostgreSQL sin necesidad de login.
- Bandeja interna `/solicitudes` para Administración, Supervisor y Administrador General, integrada en menú del ERP real.
- Gestión de estados: Nueva, En revisión, Contactada, Cerrada, Descartada; notas internas y auditoría.
- Comprobación de campos, límite básico de 6 solicitudes/hora por IP y campo trampa antispam.
- Enlaces del sitio a `/login` para trabajadores; mantiene los módulos actuales del ERP.

## Precauciones antes de instalar

1. Desde la raíz del proyecto, ejecutar `git status --short` y confirmar que no hay cambios pendientes. Si los hay, respaldarlos antes de instalar.
2. Crear una rama nueva desde `main` para mantener estable la versión de Obras:

```powershell
git switch main
git switch -c feature/portal-publico
```

3. Extraer `Omega_Portal_FYAG_Solicitudes.zip` directamente en la **raíz del proyecto**, donde existen `Backend/` y `Frontend/`. Dejar que reemplace solo los archivos incluidos.
4. **No hay que borrar la base ni modificar el `.env`.** Se agrega una migración nueva, no se rehace la base existente.

## Instalar en Windows

Con PowerShell abierto en la raíz del proyecto:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\Omega_Portal_FYAG_Solicitudes.zip" -DestinationPath (Get-Location).Path -Force
```

Comprobar Django. Si estás en la raíz del repositorio usa `Backend\manage.py`; si ya entraste a `Backend`, usa solo `manage.py`.

```powershell
cd Backend
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py check
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py migrate
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py runserver 127.0.0.1:8001
```

En otra terminal:

```powershell
cd "C:\Users\hp\Downloads\omega githud\proyecto omega FYAG\Frontend"
npm run build
npm run dev
```

## Prueba funcional recomendada

1. Abre `http://127.0.0.1:5500/` y comprueba la página de presentación; haz clic en Servicios, Nosotros y Solicitar atención.
2. En `/solicitar`, registra una solicitud con **datos ficticios** y autoriza el contacto. Debe mostrar un número de solicitud.
3. En `/login`, ingresa con el usuario real de Administración o Administrador General. El modo demo no recibe solicitudes de PostgreSQL.
4. Abre la sección **Solicitudes de servicio**. Verifica que esté el folio enviado.
5. Selecciona la solicitud, cambia su estado a `En revisión`, escribe una nota y guarda; recarga la bandeja para confirmar persistencia.
6. Comprueba que una persona sin sesión no pueda leer `/api/obras/solicitudes/`; debe responder `401` o `403` (dependiendo de autenticación).
7. Comprueba que todo lo existente siga operativo: login, inventario, compras y Obras.

## Limitaciones declaradas

- La solicitud todavía **no se convierte automáticamente en cliente/presupuesto/obra**; debe ser evaluada por Administración. Esto evita crear datos comerciales sin aprobación.
- No incluye agenda de visitas, catálogo de precios ni cálculo automático de tarifas. Deben definirse con FYAG.
- El límite por IP usa el almacenamiento temporal de Django. Para publicar el sistema, usar Redis u otra caché compartida, HTTPS, protección antispam adicional y controles de retención/eliminación de datos.
- No envía correos de confirmación automáticamente. El resultado se confirma al usuario en pantalla y en la bandeja.
- La página se ha redactado a partir de la información del sitio público de la empresa; fotografías, logo corporativo, razón social y permisos de publicación deben verificarse con FYAG.

## Guardado en Git (solo después de las pruebas)

```powershell
git status --short
git diff --check
git add README.md GUIA_PORTAL_FYAG.md Backend/obras/models.py Backend/obras/urls.py Backend/obras/views_solicitudes.py Backend/obras/migrations/0004_solicitudservicio.py Frontend/src/App.jsx Frontend/src/main.jsx Frontend/src/PortalPublico.jsx Frontend/src/portal-publico.css Frontend/src/SolicitudesReal.jsx
git commit -m "Agregar portal FYAG y gestion de solicitudes publicas"
git push -u origin feature/portal-publico
```

No hacer merge a `main` sin comprobar el formulario y la bandeja con PostgreSQL.
