# Omega — Solicitud → Cliente → Presupuesto → Obra

Actualización incremental basada en el `main` que ya contiene el Portal FYAG y Obras.
El ZIP **no reemplaza** `App.jsx`, el portal público, el sistema de compras ni el módulo de Obras.

## 1. Crear una rama para proteger `main`

Abrir PowerShell en la raíz de Proyecto Omega:

```powershell
cd "C:\Users\hp\Downloads\omega githud\proyecto omega FYAG"
git branch --show-current
git status --short
```

**Detente si `git status --short` muestra cambios sin respaldar.** Si todo está limpio:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/solicitud-a-obra
```

## 2. Instalar el ZIP desde Descargas

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\Omega_Turbo_Solicitud_A_Obra.zip" -DestinationPath (Get-Location).Path -Force
```

## 3. Actualizar Django (con PowerShell dentro de Backend)

```powershell
cd Backend
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py check
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py makemigrations --check --dry-run
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py migrate
```

Esperado: `System check identified no issues`, `No changes detected`, `Applying obras.0005_solicitud_flujo... OK`.

### Pruebas automáticas

Con Django aún dentro de Backend:

```powershell
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py test obras.tests_portal obras.tests_flujo
```

Django intentará crear una base de datos **temporal de pruebas** en PostgreSQL. Si el usuario de PostgreSQL carece de permiso para crearla, esta prueba puede fallar antes de ejecutarse, sin indicar un error del código. No uses `flush`, `reset` ni borres la base de trabajo.

Para iniciar el backend:

```powershell
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py runserver 127.0.0.1:8001
```

## 4. Compilar React

En **otra** terminal:

```powershell
cd "C:\Users\hp\Downloads\omega githud\proyecto omega FYAG\Frontend"
npm run build
npm run dev
```

Abrir `http://127.0.0.1:5500/`.

## 5. Prueba de punta a punta

1. Enviar una solicitud ficticia desde la portada pública.
2. Iniciar sesión con `Administrador General` y entrar a **Solicitudes**. Abrir el nuevo folio.
3. En **Identificar al cliente**, seleccionar uno existente o crear uno con RUT, razón social y giro de prueba. Si el RUT ya figura en la base, el sistema **vincula** el cliente anterior en vez de duplicarlo.
4. Crear un presupuesto de prueba por `150000` pesos. Se crea **Pendiente**, sin aprobación automática.
5. En **Confirmar aprobación**, marcar la casilla y escribir cómo el cliente ficticio confirmó. Solo para pruebas: no marques esto en presupuestos reales sin consentimiento.
6. Crear la obra, opcionalmente con técnico. La solicitud queda **Cerrada** administrativamente y la obra se abre **En proceso**.
7. Entrar a **Obras y Técnicos** y verificar que la obra tiene el cliente y el presupuesto correctos.
8. Actualizar la página de Solicitudes y confirmar que aparecen el cliente, presupuesto aprobado y obra. No deben crearse duplicados al reintentar operaciones.
9. Verificar que un usuario sin sesión no puede abrir la bandeja ni usar los endpoints de conversión.

**Importante:** cerrar una solicitud tras crear la obra **no equivale a finalizar la obra**. Para finalizar se siguen exigiendo técnico, horas, materiales y hoja firmada.

## 6. Publicación en GitHub (solo si todas las pruebas pasan)

```powershell
cd "C:\Users\hp\Downloads\omega githud\proyecto omega FYAG"
git status --short
git diff --check
git add Backend/obras/models.py Backend/obras/urls.py Backend/obras/views_solicitudes.py Backend/obras/views_flujo_solicitud.py Backend/obras/migrations/0005_solicitud_flujo.py Backend/obras/tests_flujo.py Frontend/src/SolicitudesReal.jsx Frontend/src/SolicitudFlujo.jsx Frontend/src/solicitud-flujo.css INSTALACION_TURBO_SOLICITUD_A_OBRA.md
git diff --cached --check
git diff --cached --stat
git commit -m "Integrar solicitudes con clientes presupuestos y obras"
git push -u origin feature/solicitud-a-obra
```

Si todo está bien, solo entonces:

```powershell
git switch main
git pull --ff-only origin main
git merge --ff-only feature/solicitud-a-obra
git push origin main
```

Detenerse ante conflictos o errores. **Nunca** usar `git push --force` o `git reset --hard` para resolverlos.

## Alcance y precauciones

- El frontend y el backend registran acciones reales; usa información ficticia para pruebas.
- No hay envío automático de presupuesto por correo ni firma contractual: Administración registra una confirmación que obtuvo fuera de Omega.
- El monto del presupuesto es manual; aún falta un catálogo de tarifas y validación comercial.
- No se modifica la configuración de usuarios, credenciales, inventario, Cardex ni el sitio público.
- Para un despliegue real hace falta revisar protección anti-spam, privacidad, configuración del servidor y políticas de seguridad.
