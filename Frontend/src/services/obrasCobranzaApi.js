import { apiClient } from './apiClient';

export const getObrasParaCobrar = async () => (await apiClient.get('finanzas/obras-por-facturar/')).data;
export const registrarVentaDesdeObra = async (datos) => (await apiClient.post('finanzas/documentos/desde-obra/', datos)).data;
