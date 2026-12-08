# Omega Turbo — Obras → Ventas y cobranza

**Objetivo:** una obra finalizada con presupuesto aprobado aparece en Finanzas como pendiente de registrar venta. Administración revisa y confirma un documento interno; el sistema no emite facturas del SII ni registra pagos automáticamente.

## Antes de empezar

Esta actualización **complementa Finanzas Fase 1**, debe estar instalado y probado. No reemplaza Obras ni el portal. Lee `git status --short` y `git branch --show-current`: si estás en `main` y tu árbol está limpio, crea una rama `git switch -c feature/obra-a-cobranza`. Si ya estás en una rama de desarrollo con Finanzas Fase 1 y correcciones pendientes, **continúa en esa rama** y no cambies a main ni descartes cambios.

## Instalación (PowerShell, raíz del proyecto)

```powershell
cd "C:\Users\hp\Downloads\omega githud\proyecto omega FYAG"
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\Omega_Turbo_Obras_A_Cobranza.zip" -DestinationPath (Get-Location).Path -Force
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" tools\instalar_obra_cobranza.py
```

El instalador verifica anclas de código antes de modificar nada, respalda en Descargas los cuatro archivos originales que debe cambiar y es repetible. El ZIP agrega archivos nuevos y **no** contiene un `Backend/finanzas/views.py` ni `Frontend/src/ObrasReal.jsx` que sobreescriban tus personalizaciones.

## Validaciones

```powershell
cd Backend
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py check
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py makemigrations --check --dry-run
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py test finanzas.tests_obras_cobro
cd ..\Frontend
npm run build
```

No hay migración nueva. Si los tests necesitan una base temporal y PostgreSQL rechaza crearla, corrige los permisos del usuario de prueba sin alterar tus datos. Ante un error, **no hagas commit** y comparte el error completo.

## Prueba funcional

1. Inicia Django y Vite como lo haces normalmente. Con una cuenta de Administración o Administrador General, entra a Obras y Técnicos y abre una obra *Finalizada* con presupuesto *Aprobado* y monto mayor que cero (por ejemplo, la obra #5 si cumple las condiciones).
2. Aparecerá **Ir a Finanzas y preparar cobro**. Al entrar, la obra debe aparecer en **Obras pendientes de facturación**.
3. Haz clic en **Preparar cobro**. La interfaz precarga cliente, servicio y monto del presupuesto. Revisa referencia, tipo, monto, fecha de emisión y vencimiento. Para pruebas elige **Registro interno**.
4. Pulsa **Registrar documento y dejar pendiente de cobro**. La obra deja de aparecer como pendiente, y se crea **un documento vigente** en la tabla de ventas. Todavía no existe un pago.
5. Pulsa **Ver / Cobrar** en el documento recién creado, registra un abono parcial, y verifica que el saldo disminuya. Prueba que un abono superior al saldo se rechace, como en Finanzas Fase 1.
6. Refresca la página, vuelve a Obras y repite la acción. Finanzas debe informar que ya existe un documento; **no debe crear otro**.

**Importante:** los importes son de prueba; no uses documentos fiscales ni datos de un cliente real. El sistema evita un segundo documento vigente para la misma obra. Se puede anular un documento sin cobros siguiendo la política actual y entonces preparar otro.

## Qué cambia y qué no

- `Backend/finanzas/views_obras_cobro.py`: API para obtener finalizadas pendientes y preparar documento de venta con bloqueo de concurrencia.
- `Backend/finanzas/tests_obras_cobro.py`: permisos, registro único, presupuesto y estado.
- `Frontend/src/ObrasParaCobrar.jsx` + CSS + API: panel en Finanzas.
- El instalador integra `Backend/finanzas/urls.py`, añade un control de duplicados al registro manual, monta el panel en `FinanzasCobrosReal.jsx` y el botón en `ObrasReal.jsx`.
- No modifica `Backend/obras/models.py` ni agrega nuevas migraciones.
- No emite documentos tributarios del SII, no calcula rentabilidad neta y no registra cobros automáticamente.

### Cuando todo funcione, publicar

Desde la raíz:

```powershell
git status --short
git diff --check
# revisar que no haya secretos ni respaldos
# luego agregar rutas específicas:
git add Backend/finanzas/urls.py Backend/finanzas/views.py Backend/finanzas/views_obras_cobro.py Backend/finanzas/tests_obras_cobro.py Frontend/src/FinanzasCobrosReal.jsx Frontend/src/ObrasReal.jsx Frontend/src/ObrasParaCobrar.jsx Frontend/src/obras-cobranza.css Frontend/src/services/obrasCobranzaApi.js tools/instalar_obra_cobranza.py GUIA_OBRAS_A_COBRANZA.md
```

**No publiques hasta comprobar** las pruebas y que toda Finanzas Fase 1 también esté staged/committed en tu rama, porque `main` publicado anteriormente aún no contenía ese módulo.
