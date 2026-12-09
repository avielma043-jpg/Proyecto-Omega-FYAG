import { apiClient } from "./apiClient";

/** Lee vencimientos sin modificar cuentas ni registrar pagos. */
export async function getAlertasVencimiento(dias = 14) {
  const { data } = await apiClient.get("finanzas/alertas-vencimientos/", {
    params: { dias },
    timeout: 15000,
  });
  return data;
}
