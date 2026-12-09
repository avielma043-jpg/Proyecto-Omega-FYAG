import { apiClient } from './apiClient';

export const getDocumentosVenta = async () => (await apiClient.get('finanzas/documentos/')).data;
export const crearDocumentoVenta = async (datos) => (await apiClient.post('finanzas/documentos/', datos)).data;
export const getResumenCobranza = async () => (await apiClient.get('finanzas/resumen/')).data;
export const getPagosCliente = async (docId) => (await apiClient.get('finanzas/pagos/', { params: { id_documento: docId } })).data;
export const crearPagoCliente = async (datos) => (await apiClient.post('finanzas/pagos/', datos)).data;
export const anularDocumentoVenta = async (id) => (await apiClient.post(`finanzas/documentos/${id}/anular/`)).data;
