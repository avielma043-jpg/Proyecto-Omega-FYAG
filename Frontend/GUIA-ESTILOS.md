# Guía de estilos del ERP Omega FYAG

El ERP usa los estilos de `src/omega-visual-v2.css` y los ajustes de interacción de `src/erp-ux.css`. El dashboard conserva sus tarjetas y gráfico en `src/dashboard.css`.

## Colores

| Uso | Valores utilizados |
| --- | --- |
| Identidad y navegación | Azul marino `#0b1830`; texto principal `#172b42`; texto secundario `#597089`. |
| Superficies | Fondo `#edf3f8`, tarjeta blanca y borde `#dce6f0`. |
| Acción principal | Azul `#2563eb` a `#1c76d4` con texto blanco. |
| Acción secundaria | Fondo `#f8fbff`, texto `#31526f` y borde `#d1dfeb`. |
| Acción peligrosa | Texto `#a32338`, fondo `#fff0f2` y borde `#e9aab6`. |
| Foco de teclado | Contorno de 3 px en `#087e76` sobre superficies claras y `#70efd6` en el menú oscuro. |
| Mensajes | Borde verde `#0c9c72` para confirmación, rojo `#cb3445` para error y azul `#3977d3` para información. |
| Dashboard | Tarjetas de saldos `#edf7f5`, tarjetas de pagos `#f0f5fb` y barras `#158171` o `#46789a`. |

## Tipografía, espaciado y controles

- Familia del ERP `Inter`, `Segoe UI`, `system-ui`, `Arial`, `sans-serif`. Los botones base y los mensajes usan 13 px, las etiquetas de formulario 12 px y las etiquetas de estado 11 px. El título del dashboard escala de 24 a 34 px y sus valores de 22 a 32 px.
- Botón base de altura mínima de 44 px y radio de 11 px. La variante compacta `sm` parte de 38 px y `tiny` de 36 px. El botón de cierre de diálogo mide 44 × 44 px.
- Los campos `.form-control` ocupan el ancho disponible, parten de 48 px y usan texto de 14 px. `.form-grid` usa dos columnas con 14 px de separación horizontal. En móvil, los campos del ERP que usan `.form-control` tienen texto de 16 px.
- El dashboard usa 12 px entre tarjetas y 22 px entre secciones en escritorio, y 16 px entre secciones en móvil.
- Los diálogos usan un ancho de hasta 580 px, o 750 px con `wide`, y alto máximo de 91 % del viewport dinámico, limitado a 850 px. El contenido se desplaza dentro de la ventana.

## Puntos de quiebre

| Ancho | Comportamiento |
| --- | --- |
| Hasta 1100 px | Se reduce el ancho de la barra lateral. |
| Hasta 1000 px | Vencimientos del dashboard pasa de dos columnas a una. |
| Hasta 760 px | Navegación superior desplazable, formularios en una columna y tablas anchas con desplazamiento horizontal. El cierre de sesión está en la cabecera. |
| Desde 370 hasta 550 px | Las tarjetas de indicadores del dashboard usan dos columnas. |

## Aplicación

- Reutilizar `FormField` para vincular cada etiqueta al control. Usar `Modal` para que el navegador gestione el foco y Escape. Mantener visible la acción de cancelar y devolver el foco al control de apertura al cerrar.
- Usar `btn primary` para la acción principal, `btn ghost` para cancelar o consultar y `btn danger` para eliminar o anular. Nombrar la acción en texto visible.
- Anunciar la carga y el éxito con `role="status"` y los errores con `role="alert"`. Indicar qué pasó y, si corresponde, cómo volver a intentar.
- Mantener encabezados de tabla y dar nombre accesible a las regiones desplazables que se recorren con teclado.
