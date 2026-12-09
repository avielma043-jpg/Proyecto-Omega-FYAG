# Omega — Finanzas Fase 1 (documentos internos y cobranza)

## Objetivo y alcance

Agrega documentos de venta **internos** vinculables a clientes y obras, permite abonos parciales en CLP y muestra el saldo pendiente y vencido. **No emite documentos tributarios electrónicos del SII**, no permite conciliación bancaria, no calcula impuestos automáticamente ni utilidad neta, y no sustituye un software contable.

## Instalación (PowerShell en la raíz del repositorio)

1. Haz commit de tus cambios anteriores y crea una rama nueva desde `main`.
2. Extrae el ZIP desde la raíz del repositorio. Requiere `Frontend/` y `Backend/` existentes.
3. Ejecuta el instalador conservador (parchea tres puntos de montaje, sin reemplazar módulos existentes):

```powershell
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" tools\instalar_finanzas_fase1.py
```

4. Comprueba Django y aplica la migración:

```powershell
cd Backend
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py check
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py makemigrations --check --dry-run
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py migrate
```

5. Desde `Backend`, valida Python con una base temporal:

```powershell
& "C:\Users\hp\Downloads\omega githud\Omega-main backend\.venv\Scripts\python.exe" manage.py test finanzas
```

6. Comprueba y abre el frontend:

```powershell
cd ..\Frontend
npm run build
npm run dev
```

7. Inicia Django en otra consola con `manage.py runserver 127.0.0.1:8001`. Entra a **Clientes y Finanzas** y desplázate a **Ventas y cobranza**.

## Prueba punta a punta

- Registra un documento con referencia **VTA-PRUEBA-001**, cliente existente, monto **150000**, fecha de emisión y vencimiento válidas. Verifica que aparece en la tabla y en el resumen.
- Abre **Ver/Cobrar**. Registra un abono de **40000** con medio Transferencia. Verifica que el saldo queda en **110000**.
- Registra un segundo abono de **50000**. El saldo debe quedar en **60000**.
- Intenta abonar **61000**: debe mostrar un error y **no** registrar ese pago.
- Intenta registrar otra venta con la referencia **VTA-PRUEBA-001**: debe rechazarla como duplicada.
- Abre la página con un usuario Técnico: no debe poder consultar ni modificar `api/finanzas`.
- Comprueba que el historial conserva los abonos al actualizar. Ninguna acción debe crear ingresos en Cardex.

## Permisos, modelo y próximos pasos

Acceso solo a **Administrador General** y **Administración**, con validación en el servidor. Los técnicos y la Bodega quedan excluidos. El backend serializa cobros sobre cada documento, no permite pagos superiores al saldo y conserva un UUID para reintentos seguros. Un documento con cobros no puede anularse.

No es la rentabilidad completa. En una segunda fase: cuentas por pagar, gastos generales y panel de ingresos/costos diferenciados; luego permisos de Gerencia vs. TI. El listado muestra hasta 250 documentos recientes (pendiente implementar paginación y filtros de fecha).

**Precaución:** utiliza datos ficticios en tu base de pruebas, no referenciales fiscales reales. El instalador guarda respaldos fuera del repositorio bajo `Downloads`.
