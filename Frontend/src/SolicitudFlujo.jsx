import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from './services/apiClient';
import './solicitud-flujo.css';

const items = data => Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
const pesos = n => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(Number(n || 0));

function mensajeError(e) {
  if (e?.response?.status === 401) return 'Tu sesión ha vencido. Inicia sesión nuevamente.';
  if (e?.response?.status === 403) return 'Tu perfil no tiene permiso para realizar esta operación.';
  const d = e?.response?.data;
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') {
    return Object.entries(d).map(([k,v]) => (k === 'non_field_errors' ? '' : `${k}: `) +
      (Array.isArray(v) ? v.join(', ') : String(v))).join(' · ');
  }
  return e?.message || 'No se pudo completar la operación.';
}

const etapas = [
  ['Cliente', 'id_cliente'],
  ['Presupuesto', 'id_presupuesto'],
  ['Aprobación', 'aprobado'],
  ['Obra', 'id_obra'],
];

export default function SolicitudFlujo({ solicitud, onActualizada }) {
  const [clientes, setClientes] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [cargandoListas, setCargandoListas] = useState(true);
  const [avisoListas, setAvisoListas] = useState('');
  const [modoCliente, setModoCliente] = useState('existente');
  const [clienteExistente, setClienteExistente] = useState('');
  const [rut, setRut] = useState('');
  const [razonSocial, setRazonSocial] = useState(solicitud.empresa || solicitud.nombre || '');
  const [giro, setGiro] = useState('');
  const [monto, setMonto] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [observacion, setObservacion] = useState('');
  const [tipoServicio, setTipoServicio] = useState(solicitud.tipo_servicio || '');
  const [tecnico, setTecnico] = useState('');
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const descartada = solicitud.estado === 'Descartada';

  useEffect(() => {
    let activo = true;
    setError(''); setAviso('');
    setMonto(''); setConfirmado(false); setObservacion('');
    setRut(''); setGiro(''); setRazonSocial(solicitud.empresa || solicitud.nombre || '');
    setTipoServicio(solicitud.tipo_servicio || ''); setClienteExistente(''); setTecnico('');
    setCargandoListas(true); setAvisoListas('');
    Promise.allSettled([
      apiClient.get('obras/clientes/'),
      apiClient.get('lookups/tecnicos/'),
    ]).then(([cl, te]) => {
      if (!activo) return;
      if (cl.status === 'fulfilled') setClientes(items(cl.value.data));
      else setAvisoListas('No se pudo cargar el listado de clientes. Puedes registrar un cliente nuevo.');
      if (te.status === 'fulfilled') setTecnicos(items(te.value.data));
      setCargandoListas(false);
    });
    return () => { activo = false; };
    // Reiniciar el formulario solo al seleccionar otra solicitud.
  }, [solicitud.id]);

  async function ejecutar(accion, datos, descripcion) {
    if (ocupado) return;
    setOcupado(accion); setError(''); setAviso('');
    try {
      const { data } = await apiClient.post(`obras/solicitudes/${solicitud.id}/${accion}/`, datos);
      onActualizada(data);
      setAviso(descripcion);
      if (accion === 'cliente') {
        try {
          const r = await apiClient.get('obras/clientes/');
          setClientes(items(r.data));
        } catch { /* La acción ya fue guardada. */ }
      }
      if (accion === 'confirmar-presupuesto') setConfirmado(false);
    } catch (err) {
      setError(mensajeError(err));
    } finally { setOcupado(''); }
  }

  function vincularCliente(event) {
    event.preventDefault();
    if (modoCliente === 'existente') {
      if (!clienteExistente) { setError('Selecciona un cliente registrado.'); return; }
      ejecutar('cliente', { id_cliente: Number(clienteExistente) }, 'Cliente asociado correctamente.');
    } else {
      ejecutar('cliente', {
        rut: rut.replace(/\./g, '').trim().toUpperCase(),
        razon_social: razonSocial.trim(), giro: giro.trim()
      }, 'Cliente asociado correctamente.');
    }
  }

  function crearPresupuesto(event) {
    event.preventDefault();
    const total = Number(monto);
    if (!Number.isSafeInteger(total) || total <= 0 || total > 2147483647) {
      setError('El presupuesto debe ser un monto válido en pesos, mayor que cero.'); return;
    }
    if (!window.confirm(`¿Crear un presupuesto PENDIENTE por ${pesos(total)} para la solicitud #${solicitud.id}?`)) return;
    ejecutar('presupuesto', { monto_total: total }, `Presupuesto por ${pesos(total)} creado. Falta la aprobación del cliente.`);
  }

  function aprobarPresupuesto(event) {
    event.preventDefault();
    if (!confirmado || observacion.trim().length < 8) {
      setError('Confirma la aprobación del cliente y explica por qué medio la comunicó.'); return;
    }
    if (!window.confirm('¿Confirmas que el cliente aprobó este presupuesto? Esta acción quedará registrada.')) return;
    ejecutar('confirmar-presupuesto', { confirmado_por_cliente: true, observacion: observacion.trim() }, 'Aprobación registrada. Ya puedes crear una obra.');
  }

  function crearObra(event) {
    event.preventDefault();
    if (!tipoServicio.trim()) { setError('Indica el tipo de trabajo.'); return; }
    if (!window.confirm('¿Crear una obra nueva a partir del presupuesto APROBADO?')) return;
    ejecutar('obra', {
      tipo_servicio: tipoServicio.trim(),
      id_tecnico: tecnico ? Number(tecnico) : null
    }, 'Obra creada correctamente. Puedes gestionarla desde Obras y Técnicos.');
  }

  return <section className="sf-flow" aria-label="Conversión de solicitud en obra">
    <div className="sf-head"><div><span className="sf-kicker">GESTIÓN COMERCIAL</span><h3>De solicitud a obra</h3><p>Avanza por etapas, sin copiar los datos del cliente ni generar obras duplicadas.</p></div><span className="sf-folio">Folio #{solicitud.id}</span></div>
    <div className="sf-steps" aria-label="Progreso de la solicitud">
      {etapas.map(([titulo, campo], idx) => {
        const completo = campo === 'aprobado'
          ? solicitud.presupuesto_estado === 'Aprobado'
          : !!solicitud[campo];
        return <div className={`sf-step ${completo ? 'sf-done' : ''}`} key={campo}>
          <span className="sf-num">{completo ? '✓' : idx + 1}</span>
          <span>{titulo}</span>
        </div>;
      })}
    </div>
    {descartada && <div className="sf-alert" role="status">Esta solicitud está descartada. Cambia su estado desde el seguimiento antes de continuar.</div>}
    {avisoListas && <p className="sf-help">{avisoListas}</p>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {aviso && <div className="success-banner" role="status">{aviso}</div>}

    <div className="sf-panel">
      <div className="sf-panel-header"><span className="sf-section">01</span><div><h4>Identificar al cliente</h4><p>Vincula un cliente registrado o crea una ficha nueva con su RUT.</p></div></div>
      {solicitud.id_cliente ? <div className="sf-summary"><strong>{solicitud.cliente_nombre || `Cliente #${solicitud.id_cliente}`}</strong><span>Ficha #{solicitud.id_cliente} vinculada</span><Link to="/finance">Ver Clientes y Finanzas</Link></div>
      : <form onSubmit={vincularCliente}>
        <div className="sf-toggle" role="group" aria-label="Tipo de cliente"><button type="button" className={modoCliente === 'existente' ? 'sf-active' : ''} onClick={() => setModoCliente('existente')}>Cliente existente</button><button type="button" className={modoCliente === 'nuevo' ? 'sf-active' : ''} onClick={() => setModoCliente('nuevo')}>Registrar nuevo</button></div>
        {modoCliente === 'existente' ? <div className="form-field"><label htmlFor="sf-cliente-existente">Cliente registrado</label><select id="sf-cliente-existente" className="form-control" value={clienteExistente} onChange={e => setClienteExistente(e.target.value)} required><option value="">Selecciona un cliente</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.razon_social} ({c.rut})</option>)}</select>{!cargandoListas && !clientes.length && <p className="sf-help">No hay clientes cargados; utiliza «Registrar nuevo».</p>}</div>
        : <div className="sf-fields"><div className="form-field"><label htmlFor="sf-rut">RUT del cliente *</label><input id="sf-rut" className="form-control" value={rut} onChange={e => setRut(e.target.value)} required placeholder="12345678-9" maxLength={12}/></div><div className="form-field"><label htmlFor="sf-razon">Razón social o nombre *</label><input id="sf-razon" className="form-control" value={razonSocial} onChange={e => setRazonSocial(e.target.value)} required maxLength={200}/></div><div className="form-field"><label htmlFor="sf-giro">Giro *</label><input id="sf-giro" className="form-control" value={giro} onChange={e => setGiro(e.target.value)} required maxLength={150} placeholder="Ej.: Mantención industrial"/></div></div>}
        <button className="btn primary" type="submit" disabled={!!ocupado || descartada || (modoCliente === 'existente' && cargandoListas)}>{ocupado === 'cliente' ? 'Guardando…' : 'Vincular cliente'}</button>
      </form>}
    </div>

    <div className="sf-panel">
      <div className="sf-panel-header"><span className="sf-section">02</span><div><h4>Preparar presupuesto</h4><p>El monto se ingresa en pesos chilenos y parte como pendiente.</p></div></div>
      {!solicitud.id_cliente ? <p className="sf-wait">Primero identifica al cliente.</p>
        : solicitud.id_presupuesto ? <div className="sf-summary"><strong>{pesos(solicitud.presupuesto_monto)}</strong><span>Presupuesto #{solicitud.id_presupuesto} · {solicitud.presupuesto_estado}</span><Link to="/finance">Ver presupuesto</Link></div>
          : <form onSubmit={crearPresupuesto}><div className="form-field"><label htmlFor="sf-monto">Monto estimado en CLP *</label><input id="sf-monto" className="form-control" type="number" step="1" min="1" max="2147483647" value={monto} onChange={e => setMonto(e.target.value)} placeholder="Ej.: 150000" required/></div><p className="sf-help">El presupuesto no se considera aceptado hasta registrar la confirmación del cliente.</p><button type="submit" className="btn primary" disabled={!!ocupado || descartada}>{ocupado === 'presupuesto' ? 'Creando…' : 'Crear presupuesto pendiente'}</button></form>}
    </div>

    <div className="sf-panel">
      <div className="sf-panel-header"><span className="sf-section">03</span><div><h4>Confirmar aprobación</h4><p>Registra que el cliente aceptó la cotización antes de abrir la obra.</p></div></div>
      {!solicitud.id_presupuesto ? <p className="sf-wait">Primero crea el presupuesto.</p>
        : solicitud.presupuesto_estado === 'Aprobado' ? <div className="sf-summary"><strong>Presupuesto aprobado</strong><span>La autorización ya quedó registrada.</span></div>
          : solicitud.presupuesto_estado === 'Rechazado' ? <p className="sf-wait">El presupuesto fue rechazado. Revísalo desde Clientes y Finanzas.</p>
            : <form onSubmit={aprobarPresupuesto}><div className="form-field"><label htmlFor="sf-confirmacion">¿Cómo confirmó el cliente? *</label><textarea id="sf-confirmacion" className="form-control" value={observacion} onChange={e => setObservacion(e.target.value)} required minLength={8} maxLength={500} rows={3} placeholder="Ej.: Cliente aprobó por correo el 7 de diciembre"/></div><label className="sf-check"><input type="checkbox" checked={confirmado} onChange={e => setConfirmado(e.target.checked)} required/> Confirmo que el cliente aprobó efectivamente este presupuesto.</label><button type="submit" className="btn primary" disabled={!!ocupado || descartada || !confirmado}>{ocupado === 'confirmar-presupuesto' ? 'Confirmando…' : 'Registrar aprobación'}</button></form>}
    </div>

    <div className="sf-panel">
      <div className="sf-panel-header"><span className="sf-section">04</span><div><h4>Crear obra</h4><p>Se vincularán automáticamente el cliente y el presupuesto aprobado.</p></div></div>
      {solicitud.id_obra ? <div className="sf-summary"><strong>Obra #{solicitud.id_obra}</strong><span>{solicitud.obra_estado || 'En proceso'}</span><Link to="/works">Abrir Obras y Técnicos</Link></div>
        : solicitud.presupuesto_estado !== 'Aprobado' ? <p className="sf-wait">Disponible cuando el presupuesto esté aprobado.</p>
          : <form onSubmit={crearObra}><div className="sf-fields"><div className="form-field"><label htmlFor="sf-tipo">Tipo de trabajo *</label><input id="sf-tipo" className="form-control" value={tipoServicio} onChange={e => setTipoServicio(e.target.value)} required maxLength={100}/></div><div className="form-field"><label htmlFor="sf-tecnico">Técnico (opcional)</label><select id="sf-tecnico" className="form-control" value={tecnico} onChange={e => setTecnico(e.target.value)}><option value="">Asignar más adelante</option>{tecnicos.map(t => <option key={t.id_usuario} value={t.id_usuario}>{[t.first_name,t.last_name].filter(Boolean).join(' ') || t.username}</option>)}</select></div></div><button type="submit" className="btn primary" disabled={!!ocupado || descartada}>{ocupado === 'obra' ? 'Creando…' : 'Crear obra en proceso'}</button></form>}
    </div>
    <p className="sf-disclaimer">Esta sección registra operaciones reales. Una solicitud no se convierte en obra sin aprobación expresa del presupuesto. El estado «Cerrada» corresponde a la gestión de la solicitud, no a la finalización de la obra.</p>
  </section>;
}
