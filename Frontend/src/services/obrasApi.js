import { apiClient } from "./apiClient";

// Todas las rutas son relativas a /api/ (vite.config.js -> Django :8001).
export async function getObras() {
  const { data } = await apiClient.get("obras/obras/");
  return data;
}

export async function createObra(payload) {
  const { data } = await apiClient.post("obras/obras/", payload);
  return data;
}

export async function updateObra(id, payload) {
  const { data } = await apiClient.patch(`obras/obras/${id}/`, payload);
  return data;
}

export async function getClientesParaObras() {
  const { data } = await apiClient.get("obras/lookups/clientes/");
  return data;
}

export async function getTecnicosParaObras() {
  // core.urls está incluido en /api/, no en /api/core/.
  const { data } = await apiClient.get("lookups/tecnicos/");
  return data;
}

export async function getPresupuestosParaObras() {
  const { data } = await apiClient.get("obras/presupuestos/");
  return data;
}
