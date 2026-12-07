# Proyecto Omega — FYAG (React + Django + PostgreSQL)

**Guía de instalación para colaboradores (Javier, profesor y equipo).**  
Actualizada: **7 de diciembre de 2026**. Este repositorio contiene el ERP para **Frío y Agroindustria SpA**.

> **Importante:** `main` es la rama estable. Obras y Técnicos tiene su flujo principal integrado y probado localmente. El portal público y la bandeja de solicitudes se incorporan mediante `GUIA_PORTAL_FYAG.md`. El proyecto no incluye la base de datos local de ningún integrante.

## 1. Qué funciona y qué no

| Área | Estado confirmado / alcance |
|---|---|
| Acceso JWT, roles y usuarios | Login real contra Django; revisar permisos según usuario |
| Inventario y Cardex | Artículos y movimientos con PostgreSQL; probado en entorno local |
| Compras | Proveedores y facturas con varios artículos; sus movimientos se registran automáticamente en Cardex |
| Dashboard | Pantalla integrada con endpoints analíticos; requiere comprobar datos/roles en el equipo nuevo |
| Clientes y Presupuestos | Formularios/listados conectados a Django; revisar funcionamiento en cada equipo |
| Reportes | Cardex, stock crítico, rentabilidad y exportación Excel según permisos de API |
| Obras y Técnicos | Flujo operativo integrado y probado localmente: creación, técnicos, materiales múltiples, horas, firma de servicio, PDF y cierre |
| Portal público y solicitudes | En actualización: portada, formulario sin cuenta y bandeja de gestión. Requiere migración y prueba local antes de publicarse |
| Finanzas/cobranza | **Parcial**: presupuestos reales, sin API completa de cobranza de ventas |
| Móvil/offline | **Prototipo**: no afirmar que sincronización offline de producción esté terminada |
| Diseño | Capa visual V2 + ajustes iniciales de heurísticas de Nielsen; evaluación no exhaustiva |

## 2. Requisitos para Windows

- **PostgreSQL** instalado e iniciado (pgAdmin 4 es opcional pero recomendado).
- **Python** compatible con las versiones de `Backend/requirements.txt` (recomendado un entorno virtual limpio).
- **Node.js y npm** compatibles con Vite 7 (Node 22 actualizado recomendado).
- **Git** y Visual Studio Code, opcionales pero recomendados.

La carpeta raíz contiene `Backend/` y `Frontend/`. **No uses las instrucciones antiguas de `Frontend/README.md` o `Backend/README.md` como referencia principal**, ya que describen etapas anteriores del proyecto (algunas rutas/puertos ya no corresponden).

## 3. Descargar la rama correcta

En PowerShell:

```powershell
git clone --branch main --single-branch https://github.com/avielma043-jpg/Proyecto-Omega-FYAG.git
cd Proyecto-Omega-FYAG
```

Si ya clonaste el proyecto antes:

```powershell
git fetch origin
git switch main
# Si la rama solo existe en remoto: git switch --track origin/main
git pull --ff-only
```

**No hagas `git pull` encima de modificaciones locales sin guardarlas primero.** Antes ejecuta `git status`.

## 4. Crear una base propia en PostgreSQL

**No utilices la misma base de datos que otro integrante.** Los archivos del proyecto **no contienen** los datos que alguien ya registró en su PostgreSQL local.

En pgAdmin, crea un usuario de PostgreSQL (por ejemplo `omega_user`) con contraseña local y una base de datos propiedad de ese usuario (por ejemplo `omega_pruebas`, o `omega_javier_dev`). Si ese usuario/base ya existe, reutilízalo y ajusta los valores del `.env`.

**No subas un respaldo `.sql`, `.dump`, `.backup`, contraseñas ni el archivo `.env` a GitHub.** Para compartir una base real hace falta un procedimiento separado de backup/restauración y autorización.

## 5. Backend Django — primera instalación

Abre una **primera terminal PowerShell** en la raíz del proyecto:

```powershell
cd Backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edita `Backend/.env` con tus propios valores. En particular:

- `DJANGO_SECRET_KEY`: una clave aleatoria distinta de la del compañero; no uses el valor de ejemplo. Después de instalar Django, puedes generar una con:
  ```powershell
  .\.venv\Scripts\python.exe -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
  ```
- `DB_NAME`: nombre de la base local creada en pgAdmin.
- `DB_USER` y `DB_PASSWORD`: credenciales **locales** de PostgreSQL.
- `DJANGO_DEBUG=True`: únicamente para desarrollo local.

Aplica las migraciones:

```powershell
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py migrate
```

### Crear roles y usuario administrador (una vez por base)

Este repositorio incluye el comando `bootstrap_omega` para no depender de que el administrador creado por defecto tenga rol/RUT correcto.

```powershell
.\.venv\Scripts\python.exe manage.py bootstrap_omega
.\.venv\Scripts\python.exe manage.py bootstrap_omega --admin-username admin_javier --admin-rut TU_RUT_SIN_PUNTOS
```

Reemplaza `TU_RUT_SIN_PUNTOS` por el RUT de la cuenta de prueba que vaya a utilizar ese integrante, con guion y dígito verificador (p. ej. formato `12345678-9`). El comando solicita la contraseña de forma interactiva, **no la publiques ni la escribas en los comandos de Git**. Si ya existe una cuenta con ese nombre, no la reemplaza.

Para iniciar Django:

```powershell
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001
```

**Deja esta terminal abierta.** Dirección: `http://127.0.0.1:8001/` (una respuesta 404 en `/` es normal: las rutas útiles están bajo `/api/`).

## 6. Frontend React — primera instalación

Abre una **segunda terminal PowerShell** en la raíz del repositorio:

```powershell
cd Frontend
npm ci
npm run build
npm run dev
```

Abre **http://127.0.0.1:5500/**. Usa las credenciales del usuario creado en el paso anterior y selecciona **inicio de sesión Django**, no modo demostración.

- El frontend utiliza Vite en el puerto **5500**.
- `Frontend/vite.config.js` redirige `/api/` a Django en **8001**. Ambos servidores deben ejecutarse al mismo tiempo.
- Si no ves datos nuevos, asegúrate de haber ingresado con la cuenta real y conectado a la DB correcta.
- El archivo `Frontend/src/main.jsx` importa en orden `styles.css`, `react-overrides.css`, `nielsen-quickfix.css` y `omega-visual-v2.css`.
- `dist/` es el resultado de `npm run build`; no se sube a Git. **`npm run preview` no usa automáticamente el proxy de desarrollo.**

## 7. Poblar una base local de demostración (OPCIONAL)

**No es necesario para instalar.** En una base nueva, los listados estarán vacíos hasta crear datos.

Si deseas registros de ejemplo, el comando `seed_demo` carga **clientes, proveedores, artículos con stock cero, un presupuesto y una obra** identificados como `DEMO`.

En la terminal del **Backend**, con `.env` configurado:

```powershell
.\.venv\Scripts\python.exe manage.py seed_demo --confirm
```

Seguridad del comando:

- Solo permite ejecutar con `DJANGO_DEBUG=True` y nombre de base que incluya `prueba`, `demo` o `test`, o termine en `_dev`.
- Usa búsqueda y creación condicional de registros para reducir duplicados al repetirlo.
- **No crea usuarios ni contraseñas, no elimina registros, no modifica stock y no inserta movimientos ficticios en Cardex.**
- Los artículos de ejemplo parten con stock `0`. Para aumentar existencias utiliza **Compras** o **Inventario** desde la aplicación, para que Django registre los movimientos correctamente.
- No ejecutes `poblar.py` de versiones antiguas ni ejecutes un `flush` en una base que tenga trabajo real.

Si necesitas una copia idéntica de las facturas de otra persona, **el poblador no sustituye una transferencia de datos autorizada**.

## 8. Comprobación rápida para Javier

1. **Login**: inicia sesión usando el nuevo administrador. Si falla, comprueba las credenciales y que Django está en 8001.
2. **Dashboard**: carga datos y no muestra errores `401/403/500`.
3. **Inventario**: consulta artículos y Cardex reales. En una base recién creada, el Cardex puede estar vacío.
4. **Compras**: crea proveedor y factura; comprueba que el inventario suba y aparezca el movimiento automático. Para pruebas, usa un folio nuevo.
5. **Clientes**: consulta clientes y presupuestos; en una base vacía puedes usar `seed_demo`.
6. **Reportes**: comprueba filtros y exportación a Excel con un usuario autorizado.
7. **Obras**: actualmente es un listado; **no presentarlo como módulo completo**.

> Importante: un **cambio visual** o un `npm run build` correcto no garantizan que los endpoints respondan. Hay que probar con Django y la DB en funcionamiento.

## 9. Problemas frecuentes

| Problema | Revisión recomendada |
|---|---|
| `Could not resolve './ClientesFinanzasReal'` | Confirma `Frontend/src/ClientesFinanzasReal.jsx` y actualiza tu copia de `main`. |
| Vite funciona, pero las API fallan | Comprueba Django en **8001** y `Frontend/vite.config.js`. |
| `password authentication failed for user` | Usuario/contraseña de PostgreSQL en `Backend/.env`, o permisos sobre la DB. |
| `relation ... does not exist` | Ejecuta `manage.py migrate` contra la base correcta. |
| `401 Unauthorized` | Inicia sesión con un usuario Django válido; comprueba fecha/caducidad del token. |
| `403 Forbidden` | Verifica el rol asociado al usuario: no todos los endpoints permiten a todos los perfiles. |
| No aparecen las facturas del compañero | **Cada PostgreSQL local es independiente**. GitHub versiona código, no su contenido. |
| `no module named ...` | Revisa que instalaste `Backend/requirements.txt` en el intérprete del entorno `.venv`. |
| `npm run build` falla | Ejecuta `npm ci` desde `Frontend/` y revisa el error exacto. |

## 10. Trabajo en equipo / Git

- Rama estable actual: **`main`**. Las nuevas funciones deben probarse en ramas de características antes de integrarlas.
- Antes de subir: `git status --short`, `npm run build`, y comprobar que `.env` esté ignorado (`git check-ignore Backend/.env`).
- No añadir `node_modules/`, `.venv/`, `dist/`, `.env`, respaldos de DB ni contraseñas.
- Para coordinar cambios con Javier, preferir **Pull Request hacia `main`**, no hacer un `git push --force`.

## Rutas útiles de la API

| Tipo | URL |
|---|---|
| Login | `POST /api/auth/login/` |
| Usuarios | `/api/usuarios/` |
| Inventario | `/api/logistica/articulos/` |
| Cardex | `/api/logistica/cardex/` |
| Proveedores | `/api/compras/proveedores/` |
| Facturas | `/api/compras/documentos/` |
| Obras | `/api/obras/obras/` |
| Clientes | `/api/obras/clientes/` |
| Presupuestos | `/api/obras/presupuestos/` |
| Dashboard | `/api/reportes/dashboard-kpis/` |
| Reportes | `/api/reportes/rentabilidad-obras/`, `/api/reportes/alertas-stock/` |

---
**Nota de alcance:** este README describe la integración actual y sus límites conocidos. El módulo Obras, el proceso público de propuestas y la PWA offline requieren trabajo adicional.


## 11. Portal público FYAG y solicitudes (actualización diciembre 2026)

- Portada: `http://127.0.0.1:5500/`. Formulario: `/solicitar`. Acceso al ERP: `/login`. Bandeja de solicitudes: `/solicitudes` para perfiles autorizados.
- Nuevo endpoint público `POST /api/obras/solicitudes/publicas/` y endpoints internos autenticados de consulta/actualización.
- La solicitud no crea cliente, presupuesto ni obra sin evaluación interna.
- Debe aplicarse la migración `0004_solicitudservicio` con `python manage.py migrate`.
- La web pública existente se presenta como **FRIO Y AGROINDUSTRIA LTDA.** mientras que el proyecto académico indica **SpA**. Confirmar la razón social real con la empresa antes de cualquier publicación; el portal usa solo el nombre comercial.
- **Privacidad:** prototipo académico. Antes de recibir datos reales por Internet, requieren autorización de FYAG, política de privacidad, HTTPS y controles antispam/de seguridad en producción.

Más información en `GUIA_PORTAL_FYAG.md`.
