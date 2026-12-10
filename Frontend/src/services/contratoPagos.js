export function validarCuentaPago(cuenta, id, campoId, camposMonto) {
  if (
    cuenta?.[campoId] !== Number(id) ||
    !Array.isArray(cuenta?.pagos) ||
    camposMonto.some((campo) => !Number.isSafeInteger(cuenta[campo]) || cuenta[campo] < 0) ||
    cuenta.pagos.some((pago) => !Number.isSafeInteger(pago?.id) || !Number.isSafeInteger(pago.monto) || pago.monto <= 0)
  ) {
    throw new Error('El servidor devolvió datos incompletos o de otra cuenta.');
  }
  return cuenta;
}

export function mensajePago(error, guardado = false) {
  const respuesta = error?.response;
  if (respuesta?.status === 403) return 'Tu perfil no tiene permiso para realizar esta operación.';
  if (guardado && ((error?.isAxiosError && !respuesta) || respuesta?.status >= 500)) {
    return 'No se pudo confirmar la operación. Revisa el saldo y el historial actualizado antes de volver a enviarla.';
  }
  if (error?.isAxiosError && !respuesta) return 'No se pudo conectar con el servidor. Revisa tu conexión.';
  if (respuesta?.status >= 500) return 'El servidor no pudo completar la consulta. Vuelve a intentarlo.';
  const datos = respuesta?.data;
  if (typeof datos?.detail === 'string') return datos.detail;
  if (datos && typeof datos === 'object') {
    return Object.values(datos).flat().join(' · ') || 'No fue posible completar la operación.';
  }
  return error?.message || 'No fue posible completar la operación.';
}
