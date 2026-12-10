import { puedeAccederModulo } from './access.js';

export function permisosDashboard(rol) {
  const habilitado = puedeAccederModulo(rol, 'dashboard');
  const finanzas = habilitado && puedeAccederModulo(rol, 'finance');
  return {
    habilitado,
    finanzas,
    presupuestos: finanzas || rol === 'Supervisor de Obras',
  };
}

const respuestaIncompleta = 'El servidor devolvió datos incompletos. Actualiza para volver a consultar.';

export function listaDashboard(data, completa = false) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results) && (!completa ||
      (data.next === null && data.previous === null && data.count === data.results.length))) return data.results;
  throw new Error(respuestaIncompleta);
}

export function montoDashboard(valor) {
  return Number.isSafeInteger(valor) ? valor : null;
}

export function sumarPagosRegistrados(registros, campo) {
  if (!registros.length) return null;
  let total = 0;
  for (const registro of registros) {
    const monto = montoDashboard(registro?.[campo]);
    if (monto === null || monto < 0 || !Number.isSafeInteger(total + monto)) throw new Error(respuestaIncompleta);
    total += monto;
  }
  return total;
}

export function contarPresupuestosPendientes(data) {
  const presupuestos = listaDashboard(data, true);
  if (presupuestos.some((p) => !['Pendiente', 'Aprobado', 'Rechazado'].includes(p?.estado))) {
    throw new Error(respuestaIncompleta);
  }
  return presupuestos.filter((p) => p.estado === 'Pendiente').length;
}

export function estadosDashboard(agrupados) {
  if (!agrupados || typeof agrupados !== 'object' || Array.isArray(agrupados) ||
      Object.values(agrupados).some((valor) => !Number.isSafeInteger(valor) || valor < 0)) return null;
  return Object.fromEntries(['En proceso', 'Finalizada', 'Suspendida', 'Cancelada'].map((estado) => [estado, agrupados[estado] ?? 0]));
}

export async function consultarCobrosDashboard(data, consultarCuenta, signal) {
  const obras = listaDashboard(data, true);
  if (obras.some((obra) => !Number.isSafeInteger(obra?.id) || obra.id <= 0)) throw new Error(respuestaIncompleta);
  const cuentas = [];
  for (let inicio = 0; inicio < obras.length; inicio += 6) {
    signal.throwIfAborted();
    const grupo = await Promise.all(obras.slice(inicio, inicio + 6).map(async ({ id }) => {
      try {
        return await consultarCuenta(id, signal);
      } catch (error) {
        if (error?.response?.status === 404) return null;
        throw error;
      }
    }));
    cuentas.push(...grupo.filter(Boolean));
  }
  return sumarPagosRegistrados(cuentas, 'total_abonado');
}
