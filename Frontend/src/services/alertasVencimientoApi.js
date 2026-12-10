import { apiClient } from "./apiClient.js";

export const HORIZONTE_VENCIMIENTOS = 7;
const formatoFecha = /^\d{4}-\d{2}-\d{2}$/;
const respuestaInvalida = "No se pudieron mostrar los vencimientos. El servidor devolvió datos incompletos.";

function agruparAlertas(alertas, describir) {
  const grupo = { vencidos: 0, hoy: 0, proximos: 0, saldo_total: 0, items: [] };
  for (const alerta of alertas) {
    const dias = alerta?.dias_para_vencer;
    const saldo = alerta?.saldo_pendiente;
    const fecha = alerta?.fecha_vencimiento;
    if (!Number.isInteger(dias) || dias > HORIZONTE_VENCIMIENTOS ||
        !Number.isSafeInteger(saldo) || saldo <= 0 ||
        typeof fecha !== "string" || !formatoFecha.test(fecha)) {
      throw new Error(respuestaInvalida);
    }

    const situacion = dias < 0 ? "VENCIDO" : dias === 0 ? "HOY" : "PROXIMO";
    if (dias < 0) grupo.vencidos++;
    else if (dias === 0) grupo.hoy++;
    else grupo.proximos++;
    grupo.saldo_total += saldo;
    grupo.items.push({
      ...describir(alerta),
      fecha_vencimiento: fecha,
      saldo_pendiente: saldo,
      situacion,
      dias_restantes: dias,
    });
  }
  return grupo;
}

export async function getAlertasVencimiento() {
  const { data } = await apiClient.get("obras/alertas-financieras/", {
    timeout: 15000,
  });
  if (typeof data?.fecha_corte !== "string" || !formatoFecha.test(data.fecha_corte) ||
      !Array.isArray(data.cuentas_por_cobrar_alerta) || !Array.isArray(data.cuentas_por_pagar_alerta)) {
    throw new Error(respuestaInvalida);
  }

  return {
    fecha_corte: data.fecha_corte,
    resumen_global: data.resumen_global,
    cobrar: agruparAlertas(data.cuentas_por_cobrar_alerta, (alerta) => ({
      id: alerta.cuenta_id,
      referencia: `Obra #${alerta.obra_id}`,
      contraparte: alerta.cliente_razon_social,
    })),
    pagar: agruparAlertas(data.cuentas_por_pagar_alerta, (alerta) => ({
      id: alerta.documento_id,
      referencia: `${alerta.tipo_documento} ${alerta.folio}`,
      contraparte: alerta.proveedor_razon_social,
    })),
  };
}
