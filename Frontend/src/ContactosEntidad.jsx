import React, { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeAxiosError } from './api.js';
import { createContacto, deleteContacto, getContactos, updateContacto } from './services/contactosApi.js';

const campos = [
  { nombre: 'nombre', etiqueta: 'Nombre', maxLength: 150 },
  { nombre: 'rut', etiqueta: 'RUT', maxLength: 12 },
  { nombre: 'cargo', etiqueta: 'Cargo', maxLength: 100 },
  { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email', maxLength: 254 },
  { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', maxLength: 20 },
];

export default function ContactosEntidad({ tipo, entidad, editable, cerrar }) {
  const [contactos, setContactos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [seleccion, setSeleccion] = useState(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const consulta = useRef(null);
  const operacion = useRef(false);
  const titulo = useRef(null);
  const entidadId = entidad.id;

  const cargar = useCallback(async () => {
    const solicitud = {};
    consulta.current = solicitud;
    setCargando(true);
    setErrorCarga('');
    try {
      const lista = await getContactos(tipo, entidadId);
      if (consulta.current === solicitud) setContactos(lista);
    } catch (e) {
      if (consulta.current === solicitud) setErrorCarga(e.isAxiosError ? normalizeAxiosError(e).message : e.message);
    } finally {
      if (consulta.current === solicitud) setCargando(false);
    }
  }, [tipo, entidadId]);

  useEffect(() => {
    titulo.current?.focus();
    cargar();
    return () => { consulta.current = null; };
  }, [cargar]);

  const puedeOperar = editable && !cargando && !ocupado && !errorCarga;

  async function ejecutar(accion, mensaje) {
    if (!puedeOperar || operacion.current) return;
    operacion.current = true;
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      await accion();
      setAviso(mensaje);
      setSeleccion(null);
      await cargar();
    } catch (e) {
      setError(normalizeAxiosError(e).message);
    } finally {
      operacion.current = false;
      setOcupado(false);
    }
  }

  function guardar(event) {
    event.preventDefault();
    if (!seleccion || !puedeOperar || operacion.current) return;
    const datos = new FormData(event.currentTarget);
    const payload = Object.fromEntries(campos.map(({ nombre }) => [nombre, String(datos.get(nombre) || '').trim()]));
    payload.rut = payload.rut.replace(/\./g, '').toUpperCase();
    if (Object.values(payload).some((valor) => !valor)) {
      setError('Completa todos los campos del contacto.');
      return;
    }
    ejecutar(
      () => seleccion.id ? updateContacto(tipo, seleccion.id, payload) : createContacto(tipo, entidadId, payload),
      seleccion.id ? 'Contacto actualizado.' : 'Contacto registrado.'
    );
  }

  function eliminar(contacto) {
    if (!puedeOperar || operacion.current) return;
    if (!window.confirm(`¿Eliminar a ${contacto.nombre} de los contactos de ${entidad.razon_social}?`)) return;
    ejecutar(() => deleteContacto(tipo, contacto.id), 'Contacto eliminado.');
  }

  function abrir(contacto) {
    setError('');
    setSeleccion(contacto);
  }

  return (
    <section className="card" aria-label={`Contactos de ${entidad.razon_social}`}>
      <div className="page-heading">
        <h3 ref={titulo} tabIndex={-1}>Contactos de {entidad.razon_social}</h3>
        <div className="top-actions">
          <button type="button" className="btn ghost sm" onClick={cargar} disabled={cargando || ocupado}>Actualizar contactos</button>
          {editable && <button type="button" className="btn primary sm" onClick={() => abrir({})} disabled={!puedeOperar}>Nuevo contacto</button>}
          <button type="button" className="btn ghost sm" onClick={cerrar} disabled={ocupado}>Cerrar contactos</button>
        </div>
      </div>
      {cargando && <p className="helper" role="status">Consultando contactos…</p>}
      {errorCarga && <p className="error-banner" role="alert">No se pudo cargar la lista de contactos. {errorCarga}</p>}
      {error && <p className="error-banner" role="alert">{error}</p>}
      {aviso && <p className="success-banner" role="status">{aviso}</p>}
      {editable && seleccion && (
        <form key={seleccion.id ?? 'nuevo'} onSubmit={guardar}>
          <h4>{seleccion.id ? 'Editar contacto' : 'Registrar contacto'}</h4>
          <div className="form-grid">
            {campos.map(({ nombre, etiqueta, tipo: tipoCampo, maxLength }) => (
              <label className="form-field" key={nombre}>
                {etiqueta}
                <input
                  className="form-control"
                  name={nombre}
                  type={tipoCampo || 'text'}
                  maxLength={maxLength}
                  defaultValue={seleccion[nombre] ?? ''}
                  disabled={!puedeOperar}
                  required
                />
              </label>
            ))}
          </div>
          <div className="top-actions">
            <button type="submit" className="btn primary" disabled={!puedeOperar}>
              {ocupado ? 'Guardando…' : 'Guardar contacto'}
            </button>
            <button type="button" className="btn ghost" onClick={() => abrir(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </form>
      )}
      {!cargando && !errorCarga && (
        contactos.length ? (
          <div className="table-scroll omega-scroll-region" role="region" aria-label="Tabla de contactos" tabIndex={0}>
            <table className="data-table">
              <thead>
                <tr>{campos.map(({ nombre, etiqueta }) => <th key={nombre}>{etiqueta}</th>)}
                  {editable && <th>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {contactos.map((contacto) => (
                  <tr key={contacto.id}>
                    {campos.map(({ nombre }) => <td key={nombre}>{contacto[nombre] || '—'}</td>)}
                    {editable && (
                      <td>
                        <button type="button" className="btn ghost tiny" disabled={!puedeOperar} onClick={() => abrir(contacto)}>Editar contacto</button>
                        <button type="button" className="btn danger tiny" disabled={!puedeOperar} onClick={() => eliminar(contacto)}>Eliminar contacto</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="helper">No hay contactos registrados.</p>
      )}
    </section>
  );
}
