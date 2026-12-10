import { apiClient } from "./apiClient";
import { getCuentaYPagosObra } from "./finanzasCobrosApi.js";

export async function getObrasParaCobrar() {
  const [{ data: obras }, { data: clientes }] = await Promise.all([
    apiClient.get("obras/obras/"),
    apiClient.get("obras/clientes/"),
  ]);

  if (!Array.isArray(obras) || !Array.isArray(clientes)) {
    throw new Error("El servidor devolvió un listado de obras o clientes incompleto.");
  }
  const clientesMap = new Map(clientes.map((c) => [c.id, c]));

  const resultados = await Promise.all(
    obras.map(async (obra) => {
      try {
        const cuenta = await getCuentaYPagosObra(obra.id);
        const cliente = clientesMap.get(obra.id_cliente);
        return {
          ...obra,
          cliente_nombre: cliente?.razon_social || `Cliente #${obra.id_cliente}`,
          cliente_rut: cliente?.rut || "",
          cuenta,
        };
      } catch (err) {
        if (err?.response?.status === 404) {
          return null;
        }
        throw err;
      }
    })
  );

  return resultados.filter(Boolean);
}

export async function aprobarPresupuestoYGenerarCuenta(presupuestoId, payload) {
  const { data } = await apiClient.post(
    `obras/presupuestos/${encodeURIComponent(presupuestoId)}/aprobar/`,
    payload
  );
  return data;
}

export async function registrarCobroObra(obraId, payload) {
  const { data } = await apiClient.post(
    `obras/${encodeURIComponent(obraId)}/pagos/`,
    payload
  );
  return data;
}