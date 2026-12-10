export function impedimentoAprobacion(presupuesto) {
  if (presupuesto?.estado !== "Pendiente") return "Solo se puede aprobar un presupuesto pendiente.";
  if (!Array.isArray(presupuesto.detalles) || !presupuesto.detalles.length) {
    return "Agrega al menos una partida en el cotizador antes de aprobar.";
  }
  if (!(presupuesto.precio_venta_neto > 0)) {
    return "Ingresa un precio de venta neto mayor que cero. Django recalculará el total al aprobar.";
  }
  return "";
}

export function presupuestoConAprobacion(presupuesto, resultado) {
  return {
    ...presupuesto,
    estado: resultado.estado_presupuesto,
    monto_total: resultado.monto_a_cobrar_bruto,
  };
}

export function obraVinculada(obras, presupuestoId) {
  return obras.some((obra) => Number(obra.id_presupuesto) === Number(presupuestoId));
}
