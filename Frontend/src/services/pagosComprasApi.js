import { apiClient } from "./apiClient";
import { validarCuentaPago } from "./contratoPagos.js";

export async function getPagosDocumentoCompra(documentoId) {
  const { data } = await apiClient.get(
    `compras/documentos/${encodeURIComponent(documentoId)}/pagos/`
  );
  return validarCuentaPago(data, documentoId, "documento_id", ["total_final", "total_pagado", "saldo_pendiente"]);
}

export async function registrarPagoCompra(documentoId, payload) {
  const { data } = await apiClient.post(
    `compras/documentos/${encodeURIComponent(documentoId)}/pagos/`,
    payload
  );
  return data;
}

export async function anularPagoCompra(pagoId, motivo_anulacion) {
  const { data } = await apiClient.post(
    `compras/pagos/${encodeURIComponent(pagoId)}/anular/`,
    { motivo_anulacion }
  );
  return data;
}