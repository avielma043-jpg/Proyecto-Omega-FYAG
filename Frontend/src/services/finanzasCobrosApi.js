import { apiClient } from "./apiClient";
import { validarCuentaPago } from "./contratoPagos.js";

export async function getCuentaYPagosObra(obraId, signal) {
  const { data } = await apiClient.get(
    `obras/${encodeURIComponent(obraId)}/pagos/`, { signal }
  );
  return validarCuentaPago(data, obraId, "obra_id", ["monto_total", "total_abonado", "saldo_pendiente"]);
}

export async function registrarPagoObra(obraId, payload) {
  const { data } = await apiClient.post(
    `obras/${encodeURIComponent(obraId)}/pagos/`,
    payload
  );
  return data;
}

export async function anularPagoObra(pagoId, motivo_anulacion) {
  const { data } = await apiClient.post(
    `obras/pagos/${encodeURIComponent(pagoId)}/anular/`,
    { motivo_anulacion }
  );
  return data;
}

export async function getResumenAlertasFinancieras() {
  const { data } = await apiClient.get("obras/alertas-financieras/");
  return data;
}
