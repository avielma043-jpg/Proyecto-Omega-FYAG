import React, { useEffect, useRef, useState } from 'react';
import { validarComprobanteLocal } from '../../services/comprobantesObraApi';

// En móviles, el selector del sistema ofrece cámara o galería según el dispositivo.
export default function ComprobanteInput({ archivo, onArchivo, disabled = false }) {
  const [error, setError] = useState('');
  const input = useRef(null);
  useEffect(() => { if (!archivo && input.current) input.current.value = ''; }, [archivo]);
  function elegir(evento) {
    const candidato = evento.target.files?.[0] || null;
    const problema = candidato ? validarComprobanteLocal(candidato) : '';
    setError(problema);
    onArchivo(problema ? null : candidato);
    if (problema) evento.target.value = '';
  }
  return <div className="comp-input">
    <label>Foto de boleta o comprobante (opcional)
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
        onChange={elegir} disabled={disabled} />
    </label>
    <small>Tomar foto o seleccionar archivo · JPG, PNG, WebP o PDF · Máximo 5 MB.</small>
    {archivo && <div className="comp-file"><strong>{archivo.name}</strong>
      <button type="button" disabled={disabled} onClick={() => { onArchivo(null); setError(''); if (input.current) input.current.value = ''; }}>Quitar</button>
    </div>}
    {error && <p role="alert" className="comp-error">{error}</p>}
  </div>;
}
