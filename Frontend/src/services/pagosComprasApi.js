import { apiClient } from './apiClient';

export async function getPagosDocumentoCompra(id) {
  const { data } = await apiClient.get(`compras/documentos/${encodeURIComponent(id)}/pagos/`);
  return data;
}
export async function registrarPagoCompra(id, payload) {
  const { data } = await apiClient.post(`compras/documentos/${encodeURIComponent(id)}/pagos/`, payload);
  return data;
}
export async function anularPagoCompra(id, motivo_anulacion) {
  const { data } = await apiClient.post(`compras/pagos/${encodeURIComponent(id)}/anular/`, { motivo_anulacion });
  return data;
}
export async function guardarVencimientoCompra(id, fecha_vencimiento) {
  const { data } = await apiClient.patch(`compras/documentos/${encodeURIComponent(id)}/vencimiento/`, { fecha_vencimiento });
  return data;
}
export async function descargarReciboPagoCompra(id) {
  const { data } = await apiClient.get(`compras/pagos/${encodeURIComponent(id)}/comprobante/`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = `omega_pago_compra_${id}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
