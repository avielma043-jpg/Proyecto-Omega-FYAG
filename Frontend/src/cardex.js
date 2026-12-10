const tiposReversibles = new Set(['Ingreso', 'Egreso', 'Merma', 'Devolucion']);

export function interpretarCardex(data) {
  if (Array.isArray(data)) return { movimientos: data, completo: true };
  if (!Array.isArray(data?.results)) throw new Error('El servidor devolvió un historial de Cardex inválido.');
  return {
    movimientos: data.results,
    completo: data.next === null && data.previous === null && data.count === data.results.length,
  };
}

export function originalesReversados(movimientos) {
  return new Set(movimientos.filter((mov) => mov.tipo_movimiento === 'Reversa')
    .map((mov) => mov.id_movimiento_original));
}

export function movimientoReversible(movimiento, reversados) {
  return tiposReversibles.has(movimiento?.tipo_movimiento) &&
    Number.isInteger(movimiento.id) && Number.isInteger(movimiento.id_articulo) &&
    Number(movimiento.cantidad) > 0 && Number.isInteger(movimiento.precio_unitario) &&
    !reversados.has(movimiento.id);
}

export function datosReversa(movimiento, motivo, uuid) {
  return {
    tipo_movimiento: 'Reversa',
    id_movimiento_original: movimiento.id,
    id_articulo: movimiento.id_articulo,
    id_obra: movimiento.id_obra ?? null,
    cantidad: movimiento.cantidad,
    precio_unitario: movimiento.precio_unitario,
    motivo_reversa: motivo.trim(),
    client_uuid: uuid,
  };
}
