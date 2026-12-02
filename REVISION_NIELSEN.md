# Proyecto Omega — Evaluación heurística rápida de interfaz
**Fecha:** 1 de diciembre de 2026
**Alcance:** Revisión preliminar por inspección del código de React/CSS disponible y capturas del usuario. No sustituye una prueba con usuarios ni una auditoría completa en navegador.

## Hallazgos según las 10 heurísticas de Jakob Nielsen

| # | Heurística | Evaluación preliminar | Acción |
|---|---|---|---|
| 1 | Visibilidad del estado del sistema | **Parcial**: existen indicadores de carga y mensajes de resultado en algunas pantallas. | Uniformar estados cargando, éxito y error en todos los módulos. |
| 2 | Relación con el mundo real | **Bien encaminada**: artículos, facturas, Cardex, CLP y presupuestos corresponden al dominio FYAG. | Diferenciar explícitamente compras de cobros; no presentar simulaciones como datos reales. |
| 3 | Control y libertad del usuario | **Parcial**: hay botones Cancelar y navegación entre módulos. | Confirmar acciones irreversibles y explicar cómo corregir registros contables. |
| 4 | Consistencia y estándares | **Parcial**: conviven componentes reales con pantallas antiguas de demostración. | Unificar tamaño de texto, formularios, botones, estados y títulos. **Parche CSS incluido.** |
| 5 | Prevención de errores | **Parcial**: formularios con campos obligatorios; falta evaluación sistemática. | Desactivar Guardar mientras se envía; validar cantidades y evitar duplicación de facturas. |
| 6 | Reconocimiento antes que memoria | **Parcialmente cumplida**: menú y etiquetas visibles. | Mostrar unidades, requisitos y descripciones junto a campos complejos. |
| 7 | Flexibilidad y eficiencia | **Parcial**: accesos rápidos y tablas. | Añadir filtros/búsqueda y opciones de refresco donde faltan. |
| 8 | Estética y diseño minimalista | **Mejorable**: tablas con texto de 10–12 px en la hoja de estilos original. | Mejorar legibilidad, contraste, tamaños de botones y diseño adaptable. **Parche CSS incluido.** |
| 9 | Ayudar a reconocer y recuperarse de errores | **Parcial**: existen mensajes, pero su calidad varía según pantalla y API. | Mostrar errores específicos con acción de reintento y sin borrar el formulario. |
| 10 | Ayuda y documentación | **Pendiente**: no se observó una guía contextual homogénea. | Incluir ayuda breve por módulo y procedimientos de registro. |

## Cambios incluidos en el parche CSS
- Texto de tablas, etiquetas y textos secundarios más legible.
- Estilo de foco visible para navegación por teclado.
- Botones pequeños con área de interacción mayor.
- Mensajes de éxito/error más distinguibles.
- Formularios más adaptables a pantallas estrechas.
- Preferencia de movimiento reducido respetada.
- Sin cambios en rutas, credenciales, API, datos ni reglas de negocio.

## Pendientes que NO se consideran corregidos
- Estados de carga y error en todas las operaciones.
- Validación exhaustiva, accesibilidad con lector de pantalla y navegación por teclado en todos los flujos.
- Confirmaciones / reversas de operaciones contables.
- Cobranza real (el backend actual no ofrece API equivalente).
- Pruebas de usuarios y resultados de usabilidad.

## Prueba rápida antes de la demostración
1. `npm run build` sin errores.
2. Iniciar sesión en Django, abrir Dashboard, Inventario y Compras.
3. Confirmar que el Cardex muestra los movimientos de una factura multiartículo ya registrada.
4. Abrir Clientes/Finanzas y Reportes; comprobar que no salen errores de API.
5. Probar tabulación con teclado y verificar el contorno de foco.
6. Verificar al menos una pantalla estrecha en herramientas de desarrollo.
7. Si algo falla, eliminar solo la importación de `nielsen-quickfix.css` en `main.jsx` y volver a compilar.

## Alcance y honestidad
Se trata de una **revisión heurística preliminar y una primera iteración de mejoras**, no de una evaluación Nielsen completa validada mediante pruebas observacionales.
