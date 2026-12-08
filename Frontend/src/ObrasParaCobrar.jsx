import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { money } from './data';
import { getObrasParaCobrar, registrarVentaDesdeObra } from './services/obrasCobranzaApi';
import './obras-cobranza.css';

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const vencimiento = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
function mensajeError(e) {
  const d = e?.response?.data;
  if (e?.response?.status === 403) return 'No tienes permiso para preparar documentos de venta.';
  if (e?.response?.status === 401) return 'La sesión venció; inicia sesión nuevamente.';
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') return Object.entries(d).map(([k,v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join(' · ').slice(0,600);
  return e?.message || 'No fue posible completar la operación.';
}

export default function ObrasParaCobrar({ onRegistrado }) {
  const location = useLocation();
  const obraDestacada = Number(new URLSearchParams(location.search).get('obra') || 0);
  const [obras, setObras] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [seleccion, setSeleccion] = useState(null);
  const [referencia, setReferencia] = useState('');
  const [tipo, setTipo] = useState('Otro');
  const [monto, setMonto] = useState('');
  const [emision, setEmision] = useState(hoy());
  const [vence, setVence] = useState(vencimiento());
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const data = await getObrasParaCobrar();
      setObras(Array.isArray(data?.results) ? data.results : []);
      setError('');
    } catch (e) { setError(mensajeError(e)); }
    finally { setCargando(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const pendientes = useMemo(() => obras.filter(o => o.situacion === 'Pendiente de facturación'), [obras]);
  const elegida = obras.find(o => o.id_obra === seleccion) || null;
  const obraMarcada = obras.find(o => o.id_obra === obraDestacada);

  function preparar(obra) {
    setSeleccion(obra.id_obra);
    setReferencia(`INT-OBRA-${obra.id_obra}`);
    setTipo('Otro');
    setMonto(String(obra.monto_presupuesto));
    setEmision(hoy());
    setVence(vencimiento());
    setError(''); setAviso('');
  }

  async function registrar(event) {
    event.preventDefault();
    if (!elegida || guardando) return;
    const valor = Number(monto);
    if (!Number.isSafeInteger(valor) || valor <= 0) {
      setError('El monto debe ser un entero positivo en pesos chilenos.'); return;
    }
    if (vence < emision) {
      setError('La fecha de vencimiento debe ser igual o posterior a la emisión.'); return;
    }
    setGuardando(true); setError(''); setAviso('');
    try {
      const respuesta = await registrarVentaDesdeObra({
        id_obra: elegida.id_obra,
        numero_referencia: referencia.trim(),
        tipo_documento: tipo,
        monto_total: valor,
        fecha_emision: emision,
        fecha_vencimiento: vence,
      });
      setAviso(respuesta.mensaje || 'Documento registrado correctamente.');
      setSeleccion(null);
      await cargar();
      if (onRegistrado) await onRegistrado();
    } catch (e) {
      setError(mensajeError(e) + ' Antes de reintentar, actualiza y comprueba si el documento ya se registró.');
    } finally { setGuardando(false); }
  }

  return <div className="card oc-panel" id="obras-pendientes-cobro">
    <div className="page-heading oc-heading">
      <div><h3>Obras pendientes de facturación</h3><p className="helper">Aparecen automáticamente al finalizar una obra. Registrar un documento sigue requiriendo tu confirmación.</p></div>
      <button className="btn ghost" type="button" disabled={cargando || guardando} onClick={cargar}>{cargando ? 'Actualizando...' : 'Actualizar'}</button>
    </div>
    <div className="oc-count"><strong>{pendientes.length}</strong><span>obras listas para preparar el cobro</span></div>
    {error && <div role="alert" className="error-banner oc-alerta">{error}</div>}
    {aviso && <div role="status" className="success-banner oc-alerta">{aviso}</div>}
    {obraDestacada > 0 && !cargando && obraMarcada?.situacion === 'Registrada' && <p className="helper">La obra #{obraDestacada} ya tiene un documento vigente ({obraMarcada.referencia_documento}). Busca ese documento en el historial de abajo para registrar el abono.</p>}
    {obraDestacada > 0 && !cargando && obraMarcada?.situacion === 'Revisar presupuesto' && <p className="helper">La obra #{obraDestacada} necesita un presupuesto aprobado con monto positivo antes de preparar el documento.</p>}
    {!cargando && pendientes.length === 0 && <p className="helper">No hay obras finalizadas con presupuesto aprobado pendientes de registrar una venta.</p>}
    {pendientes.length > 0 && <div className="table-scroll"><table className="data-table"><thead><tr><th>Obra</th><th>Cliente</th><th>Presupuesto</th><th>Acción</th></tr></thead><tbody>
      {pendientes.map(o => <tr key={o.id_obra} className={obraDestacada === o.id_obra ? 'oc-destacada' : ''}>
        <td><strong>#{o.id_obra}</strong><small>{o.tipo_servicio}</small></td>
        <td>{o.cliente}</td><td>{money(o.monto_presupuesto)}</td>
        <td><button type="button" className="btn primary tiny" disabled={guardando} onClick={() => preparar(o)}>{seleccion === o.id_obra ? 'Seleccionada' : 'Preparar cobro'}</button></td>
      </tr>)}
    </tbody></table></div>}
    {elegida && <form className="oc-formulario" onSubmit={registrar}>
      <h4>Revisar documento para obra #{elegida.id_obra}</h4>
      <p className="helper">Cliente: <strong>{elegida.cliente}</strong> · Presupuesto aprobado: <strong>{money(elegida.monto_presupuesto)}</strong>. Esto registra una venta interna; NO emite una factura tributaria del SII ni marca la obra como pagada.</p>
      <div className="form-grid">
        <div className="form-field"><label>Referencia del documento *</label><input className="form-control" value={referencia} onChange={e => setReferencia(e.target.value)} minLength={3} maxLength={60} required /></div>
        <div className="form-field"><label>Tipo de registro *</label><select className="form-control" value={tipo} onChange={e => setTipo(e.target.value)}><option value="Otro">Registro interno</option><option value="Factura">Factura existente (solo registro)</option><option value="Boleta">Boleta existente (solo registro)</option></select></div>
        <div className="form-field"><label>Monto (CLP) *</label><input className="form-control" type="number" value={monto} min="1" step="1" onChange={e => setMonto(e.target.value)} required /></div>
        <div className="form-field"><label>Fecha de emisión *</label><input className="form-control" type="date" value={emision} onChange={e => setEmision(e.target.value)} required /></div>
        <div className="form-field"><label>Fecha de vencimiento *</label><input className="form-control" type="date" value={vence} onChange={e => setVence(e.target.value)} min={emision} required /></div>
      </div>
      {Number(monto) !== Number(elegida.monto_presupuesto) && <div className="oc-advertencia" role="status">El monto difiere del presupuesto aprobado. Verifica impuestos, ajustes y condiciones comerciales antes de guardar.</div>}
      <div className="oc-botones"><button type="button" className="btn ghost" disabled={guardando} onClick={() => setSeleccion(null)}>Cancelar</button><button className="btn primary" disabled={guardando} type="submit">{guardando ? 'Registrando...' : 'Registrar documento y dejar pendiente de cobro'}</button></div>
    </form>}
    <p className="helper oc-aclaracion">Los anticipos y ventas no vinculadas a obras pueden seguir registrándose desde «Registrar venta». No se generan cobros ni pagos sin intervención de Administración.</p>
  </div>;
}
