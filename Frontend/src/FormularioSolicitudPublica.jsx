import React, { useEffect, useRef, useState } from 'react';

const TIPOS = ['Visita técnica', 'Mantención preventiva', 'Reparación de equipo', 'Proyecto de refrigeración', 'Climatización', 'Otro'];
const CAMPOS = ['nombre', 'email', 'telefono', 'comuna', 'tipo_servicio', 'descripcion', 'empresa', 'sitio_web'];
const MENSAJES = {
  nombre: 'Escribe tu nombre completo.',
  email: 'Revisa el formato del correo electrónico.',
  telefono: 'Usa entre 8 y 25 caracteres. Puedes incluir números, espacios y el signo +.',
  comuna: 'Indica dónde se necesita el servicio.',
  tipo_servicio: 'Selecciona un tipo de servicio de la lista.',
  descripcion: 'Describe lo que necesitas en 15 a 2000 caracteres.',
  empresa: 'Usa hasta 150 caracteres para el nombre de la empresa.',
  acepta_contacto: 'Autoriza el contacto para que podamos responderte.',
};

function errorDelServidor(status, body) {
  if (status === 429) return { mensaje: 'Se alcanzó el límite de envíos. Intenta más tarde.' };
  if (status >= 500) return { mensaje: 'No pudimos confirmar el envío en este momento. Usa los datos de contacto del portal para consultar.' };
  const campos = Object.fromEntries(Object.entries(MENSAJES).filter(([campo]) => Array.isArray(body?.[campo])));
  return Object.keys(campos).length
    ? { mensaje: 'Revisa los campos indicados. Tus datos siguen en el formulario.', campos }
    : { mensaje: 'No pudimos registrar la solicitud. Revisa tus datos y vuelve a intentarlo.' };
}

export default function FormularioSolicitudPublica({ tipoInicial }) {
  const [enviando, setEnviando] = useState(false);
  const [folio, setFolio] = useState(null);
  const [error, setError] = useState(null);
  const [tipo, setTipo] = useState(() => TIPOS.includes(tipoInicial) ? tipoInicial : '');
  const solicitudEnCurso = useRef(false);
  const encabezado = useRef(null);
  const usuarioInicioOtra = useRef(false);

  useEffect(() => {
    if (TIPOS.includes(tipoInicial)) setTipo(tipoInicial);
  }, [tipoInicial]);

  useEffect(() => {
    if (folio !== null || error || usuarioInicioOtra.current) encabezado.current?.focus();
    usuarioInicioOtra.current = false;
  }, [folio, error]);

  async function enviar(event) {
    event.preventDefault();
    if (solicitudEnCurso.current) return;
    const datos = new FormData(event.currentTarget);
    const payload = Object.fromEntries(CAMPOS.map((campo) => [campo, String(datos.get(campo) ?? '').trim()]));
    payload.acepta_contacto = datos.get('acepta_contacto') === 'on';
    solicitudEnCurso.current = true;
    setEnviando(true);
    setError(null);
    try {
      const respuesta = await fetch('/api/obras/solicitudes/publicas/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const cuerpo = await respuesta.json().catch(() => null);
      if (!respuesta.ok) {
        setError(errorDelServidor(respuesta.status, cuerpo));
      } else if (respuesta.status === 201 && Number.isSafeInteger(cuerpo?.id) && cuerpo.id > 0) {
        setFolio(cuerpo.id);
      } else {
        setError({ mensaje: 'El servidor no devolvió un folio. Consulta con FYAG antes de volver a enviar.' });
      }
    } catch {
      setError({ mensaje: 'Se interrumpió la conexión y no pudimos confirmar el envío. Conservamos tus datos en el formulario.' });
    } finally {
      solicitudEnCurso.current = false;
      setEnviando(false);
    }
  }

  function estadoCampo(campo, ayuda) {
    const invalido = Boolean(error?.campos?.[campo]);
    return {
      'aria-invalid': invalido || undefined,
      'aria-describedby': [ayuda, invalido && `fy-error-${campo}`].filter(Boolean).join(' ') || undefined,
    };
  }

  function avisoCampo(campo) {
    const mensaje = error?.campos?.[campo];
    return mensaje && <small id={`fy-error-${campo}`} className="fy-error-campo">{mensaje}</small>;
  }

  return (
    <div className="fy-form-panel">
      {folio !== null ? (
        <div className="fy-ok">
          <span className="fy-ok-icono" aria-hidden="true">✓</span>
          <h3 ref={encabezado} tabIndex={-1}>Solicitud recibida</h3>
          <p className="fy-folio">Folio <strong>#{folio}</strong></p>
          <p>Guárdalo para futuras consultas. Si necesitamos más información o corresponde coordinar una visita, usaremos los datos de contacto que nos diste.</p>
          <button type="button" className="fy-pill fy-pill-oscuro" onClick={() => {
            usuarioInicioOtra.current = true;
            setTipo('');
            setFolio(null);
          }}>Enviar otra solicitud</button>
        </div>
      ) : (
        <form className="fy-formulario" onSubmit={enviar} aria-labelledby="fy-form-titulo">
          <div className="fy-form-header">
            <h3 id="fy-form-titulo" ref={error ? undefined : encabezado} tabIndex={-1}>Solicitud de servicio</h3>
            <span>* Campos obligatorios</span>
          </div>
          {error && <p ref={encabezado} tabIndex={-1} className="fy-error" role="alert">{error.mensaje}</p>}
          <fieldset disabled={enviando}>
            <div className="fy-campos">
              <label className="fy-largo">Tipo de servicio *
                <select name="tipo_servicio" value={tipo} onChange={(event) => setTipo(event.target.value)} required {...estadoCampo('tipo_servicio')}>
                  <option value="" disabled>Selecciona una opción</option>
                  {TIPOS.map((opcion) => <option key={opcion}>{opcion}</option>)}
                </select>
                {avisoCampo('tipo_servicio')}
              </label>
              <label>Nombre completo *
                <input name="nombre" autoComplete="name" required maxLength={120} {...estadoCampo('nombre')} />
                {avisoCampo('nombre')}
              </label>
              <label>Comuna donde necesitas el servicio *
                <input name="comuna" autoComplete="address-level2" required maxLength={100} {...estadoCampo('comuna')} />
                {avisoCampo('comuna')}
              </label>
              <label>Correo electrónico *
                <input name="email" type="email" autoComplete="email" required maxLength={254} {...estadoCampo('email')} />
                {avisoCampo('email')}
              </label>
              <label>Teléfono *
                <input name="telefono" type="tel" autoComplete="tel" required minLength={8} maxLength={25} {...estadoCampo('telefono')} />
                {avisoCampo('telefono')}
              </label>
              <label className="fy-largo">¿En qué podemos ayudarte? *
                <textarea name="descripcion" rows={4} minLength={15} maxLength={2000} required {...estadoCampo('descripcion', 'fy-ayuda-descripcion')} />
                <small id="fy-ayuda-descripcion">Cuéntanos qué equipo tienes y qué necesitas. Escribe al menos 15 caracteres.</small>
                {avisoCampo('descripcion')}
              </label>
              <details className="fy-largo fy-datos-opcionales" open={error?.campos?.empresa ? true : undefined}>
                <summary>Agregar empresa (opcional)</summary>
                <label>Nombre de la empresa
                  <input name="empresa" maxLength={150} autoComplete="organization" {...estadoCampo('empresa')} />
                  {avisoCampo('empresa')}
                </label>
              </details>
            </div>
            <label className="fy-autorizacion">
              <input type="checkbox" name="acepta_contacto" required {...estadoCampo('acepta_contacto')} />
              <span>Autorizo que FYAG me contacte para responder esta solicitud. *</span>
            </label>
            {avisoCampo('acepta_contacto')}
            <label className="fy-cebo" aria-hidden="true">No rellenar<input name="sitio_web" tabIndex={-1} autoComplete="off" /></label>
          </fieldset>
          <button type="submit" className="fy-pill fy-pill-oscuro fy-enviar" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar solicitud'} <span aria-hidden="true">↗</span>
          </button>
          {enviando && <p role="status" className="fy-enviando">Estamos registrando tu solicitud.</p>}
        </form>
      )}
    </div>
  );
}
