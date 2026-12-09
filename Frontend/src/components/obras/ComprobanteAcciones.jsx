import React, { useState } from 'react';
import { descargarComprobanteGasto, subirComprobanteGasto, validarComprobanteLocal } from '../../services/comprobantesObraApi';
import './comprobante-acciones.css';

export default function ComprobanteAcciones({ gasto, puedeAdjuntar = false, onActualizado, onError }) {
  const [archivo, setArchivo] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  async function ejecutar(operacion) {
    setOcupado(true);
    try { await operacion(); }
    catch (e) { onError?.(e.response?.data?.comprobante?.[0] || e.response?.data?.detail || e.message || 'Error con el archivo.'); }
    finally { setOcupado(false); }
  }
  if (gasto.tiene_comprobante_archivo) {
    return <button className="comp-action" type="button" disabled={ocupado}
      onClick={() => ejecutar(() => descargarComprobanteGasto(gasto.id))}>Descargar comprobante</button>;
  }
  if (!puedeAdjuntar || gasto.estado_aprobacion !== 'PENDIENTE') return <span className="comp-muted">Sin archivo</span>;
  return <div className="comp-actions">
    <label className="comp-action-label">Adjuntar foto/PDF
      <input type="file" disabled={ocupado} accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
        onChange={(e) => {
          const candidato = e.target.files?.[0] || null;
          const error = candidato ? validarComprobanteLocal(candidato) : '';
          if (error) onError?.(error);
          setArchivo(error ? null : candidato);
        }}/>
    </label>
    {archivo && <button className="comp-action" type="button" disabled={ocupado} onClick={() => ejecutar(async () => {
      await subirComprobanteGasto(gasto.id, archivo);
      setArchivo(null);
      await onActualizado?.();
    })}>{ocupado ? 'Adjuntando…' : 'Guardar archivo'}</button>}
  </div>;
}
