import { apiClient } from "./apiClient.js";

const endpoints = {
  cliente: { url: "obras/contactos-cliente/", relacion: "id_cliente" },
  proveedor: { url: "compras/contactos/", relacion: "id_proveedor" },
};

export async function getContactos(tipo, entidadId) {
  const { url, relacion } = endpoints[tipo];
  const { data } = await apiClient.get(url, { params: { [relacion]: entidadId } });
  const items = Array.isArray(data) ? data : data?.results;
  if (!Array.isArray(items)) throw new Error("El servidor devolvió un listado de contactos incompleto.");
  return items;
}

export async function createContacto(tipo, entidadId, campos) {
  const { url, relacion } = endpoints[tipo];
  await apiClient.post(url, { ...campos, [relacion]: entidadId });
}

export async function updateContacto(tipo, contactoId, campos) {
  await apiClient.patch(`${endpoints[tipo].url}${encodeURIComponent(contactoId)}/`, campos);
}

export async function deleteContacto(tipo, contactoId) {
  await apiClient.delete(`${endpoints[tipo].url}${encodeURIComponent(contactoId)}/`);
}
