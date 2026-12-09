import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ObrasParaCobrar from './ObrasParaCobrar';
import { money } from './data';
import { getClientes } from './services/finanzasApi';
import { getObras } from './services/obrasApi';
import {
  getDocumentosVenta, crearDocumentoVenta, getResumenCobranza,
  getPagosCliente, crearPagoCliente, anularDocumentoVenta,
} from './services/finanzasCobrosApi';
import './finanzas-cobros.css';

const lista = (data) => Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];
const hoy = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const nuevoUUID = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const n = Math.floor(Math.random() * 16);
    return (c === 'x' ? n : (n & 3) | 8).toString(16);
  });
};
function mensajeError(error) {
  const r = error?.response;
  if (r?.status === 401) return 'Tu sesión venció. Vuelve a iniciar sesión.';
  if (r?.status === 403) return 'Tu perfil no tiene permiso para gestionar ventas y cobros.';
  const data = r?.data;
  if (typeof data?.detail === 'string') return data.detail;
  if (data && typeof data === 'object') return Object.entries(data).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join(' · ');
  return error?.message || 'No se pudo contactar al servidor.';
}

export default function FinanzasCobrosReal() {
  const [documentos, setDocumentos] = useState([]);
  const [resumen, setResumen] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [obras, setObras] = useState([]);
  const [clienteDoc, setClienteDoc] = useState('');
  const [tipoDoc, setTipoDoc] = useState('Factura');
  const [mostrarNuevo, setMostrarNuevo] = useState(false);
  const [refrescarObras, setRefrescarObras] = useState(0);
  const [seleccion, setSeleccion] = useState(null);
  const [pagos, setPagos] = useState([]);
  const [anulacion, setAnulacion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const pagoToken = useRef(nuevoUUID());

  const actualizar = useCallback(async () => {
    setCargando(true);
    try {
      const [docs, info, cli, obs] = await Promise.all([
        getDocumentosVenta(), getResumenCobranza(), getClientes(), getObras(),
      ]);
      setDocumentos(lista(docs));
      setResumen(info);
      setClientes(lista(cli));
      setObras(lista(obs));
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setCargando(false);
    }
  }, []);

  const actualizarTodo = useCallback(() => {
    setRefrescarObras(v => v + 1);
    return actualizar();
  }, [actualizar]);

  useEffect(() => { actualizar(); }, [actualizar]);

  const documentoElegido = documentos.find(d => Number(d.id) === Number(seleccion)) || null;
  const obrasCliente = useMemo(() => obras.filter(o => String(o.id_cliente) === String(clienteDoc)), [obras, clienteDoc]);

  async function seleccionarDocumento(doc) {
    if (guardando) return;
    setSeleccion(doc?.id ?? null);
    setPagos([]);
    setError(''); setAviso('');
    pagoToken.current = nuevoUUID();
    if (!doc) return;
    try { setPagos(lista(await getPagosCliente(doc.id))); }
    catch (e) { setError(mensajeError(e)); }
  }

  async function registrarDocumento(event) {
    event.preventDefault();
    if (guardando) return;
    const datos = new FormData(event.currentTarget);
    const id_cliente = Number(datos.get('id_cliente'));
    const id_obra = datos.get('id_obra') ? Number(datos.get('id_obra')) : null;
    const monto_total = Number(datos.get('monto_total'));
    const payload = {
      numero_referencia: String(datos.get('numero_referencia') || '').trim(),
      tipo_documento: tipoDoc, id_cliente, id_obra,
      concepto: String(datos.get('concepto') || '').trim(),
      fecha_emision: String(datos.get('fecha_emision')),
      fecha_vencimiento: String(datos.get('fecha_vencimiento')),
      monto_total,
    };
    if (!clientes.some(c => Number(c.id) === id_cliente) || !Number.isSafeInteger(monto_total) || monto_total <= 0) {
      setError('Selecciona un cliente y un monto total válido.'); return;
    }
    if (id_obra != null && !obrasCliente.some(o => o.id === id_obra)) {
      setError('La obra debe pertenecer al cliente.'); return;
    }
    if (payload.fecha_vencimiento < payload.fecha_emision) {
      setError('La fecha de vencimiento no puede ser anterior a la emisión.'); return;
    }
    setGuardando(true); setError(''); setAviso('');
    try {
      const creado = await crearDocumentoVenta(payload);
      setMostrarNuevo(false);
      setClienteDoc('');
      setAviso(`Documento ${creado.numero_referencia} registrado correctamente.`);
      await actualizar();
    } catch (e) { setError(mensajeError(e)); }
    finally { setGuardando(false); }
  }

  async function registrarPago(event) {
    event.preventDefault();
    if (!documentoElegido || guardando) return;
    const formulario = event.currentTarget;
    const datos = new FormData(formulario);
    const monto = Number(datos.get('monto'));
    if (!Number.isSafeInteger(monto) || monto <= 0 || monto > documentoElegido.saldo_pendiente) {
      setError(`El abono debe estar entre $1 y ${money(documentoElegido.saldo_pendiente)}.`); return;
    }
    setGuardando(true); setError(''); setAviso('');
    try {
      await crearPagoCliente({
        id_documento: documentoElegido.id, monto,
        fecha_pago: String(datos.get('fecha_pago')),
        medio_pago: String(datos.get('medio_pago')),
        referencia: String(datos.get('referencia') || '').trim(),
        client_uuid: pagoToken.current,
      });
      pagoToken.current = nuevoUUID();
      setAviso(`Abono de ${money(monto)} registrado en ${documentoElegido.numero_referencia}.`);
      const [docs, info, historial] = await Promise.all([
        getDocumentosVenta(), getResumenCobranza(), getPagosCliente(documentoElegido.id),
      ]);
      setDocumentos(lista(docs)); setResumen(info); setPagos(lista(historial));
      formulario.reset();
    } catch (e) {
      // Si se perdió la respuesta, el UUID se conserva: reintentar no duplica el cobro.
      setError(`${mensajeError(e)} Comprueba el historial antes de volver a intentar.`);
      try {
        const [docs, info, historial] = await Promise.all([
          getDocumentosVenta(), getResumenCobranza(), getPagosCliente(documentoElegido.id),
        ]);
        setDocumentos(lista(docs)); setResumen(info); setPagos(lista(historial));
        const registrado = lista(historial).some(p => p.client_uuid === pagoToken.current);
        if (registrado) {
          pagoToken.current = nuevoUUID(); setError('');
          setAviso('El abono sí se había guardado correctamente. No se registró dos veces.');
        }
      } catch { /* conservar el primer mensaje y el UUID */ }
    } finally { setGuardando(false); }
  }

  async function confirmarAnulacion(doc) {
    if (guardando || !doc) return;
    setGuardando(true); setError(''); setAviso('');
    try {
      await anularDocumentoVenta(doc.id);
      setAnulacion(null);
      setAviso(`Documento ${doc.numero_referencia} anulado. Se conserva el historial.`);
      await actualizar();
    } catch (e) { setError(mensajeError(e)); }
    finally { setGuardando(false); }
  }

  return <section className="fin-seccion">
    <div className="page-heading fin-cabecera">
      <p className="helper">Consulta saldos, documentos y abonos registrados.</p>
      <div className="page-actions">
        <button type="button" className="btn ghost" disabled={guardando || cargando} onClick={actualizarTodo}>{cargando ? 'Actualizando...' : 'Actualizar cobros'}</button>
        <button type="button" className="btn primary" disabled={guardando} onClick={() => { setMostrarNuevo(v => !v); setError(''); }}>{mostrarNuevo ? 'Cancelar' : '+ Registrar venta'}</button>
      </div>
    </div>
    <div className="fin-nota"><strong>Importante:</strong> los documentos son registros internos; no emiten facturas electrónicas del SII. Los montos son de cobranza, no de utilidad neta.</div>
    {error && <div role="alert" className="error-banner fin-mensaje">{error}</div>}
    {aviso && <div role="status" className="success-banner fin-mensaje">{aviso}</div>}
    <div className="fin-indicadores">
      {[
        ['Facturado acumulado', resumen && money(resumen.facturado_acumulado)],
        ['Cobrado acumulado', resumen && money(resumen.cobrado_acumulado)],
        ['Pendiente de cobro', resumen && money(resumen.saldo_pendiente)],
        ['Saldo vencido', resumen && money(resumen.saldo_vencido)],
      ].map(([titulo, valor]) => <div key={titulo} className="card fin-indicador"><small>{titulo}</small><strong>{valor ?? '—'}</strong></div>)}
    </div>
    <ObrasParaCobrar onRegistrado={actualizar} refreshTick={refrescarObras} />

    {mostrarNuevo && <div className="card fin-panel">
      <h3>Registrar documento de venta</h3>
      <p className="helper">Usa una referencia única (ej. VTA-2026-001). Si existe una factura tributaria real, registra su folio; este formulario no la emite.</p>
      <form onSubmit={registrarDocumento}>
        <div className="form-grid">
          <div className="form-field"><label>Referencia única *</label><input className="form-control" name="numero_referencia" minLength="3" maxLength="60" required placeholder="VTA-2026-001" /></div>
          <div className="form-field"><label>Tipo de documento *</label><select className="form-control" value={tipoDoc} onChange={e => setTipoDoc(e.target.value)}><option>Factura</option><option>Boleta</option><option>Otro</option></select></div>
          <div className="form-field"><label>Cliente *</label><select className="form-control" name="id_cliente" value={clienteDoc} onChange={e => setClienteDoc(e.target.value)} required><option value="">Seleccionar cliente</option>{clientes.map(c => <option key={c.id} value={c.id}>{c.razon_social} ({c.rut})</option>)}</select></div>
          <div className="form-field"><label>Obra asociada (opcional)</label><select className="form-control" name="id_obra" key={clienteDoc} defaultValue=""><option value="">Sin obra asociada</option>{obrasCliente.map(o => <option key={o.id} value={o.id}>#{o.id} · {o.tipo_servicio}</option>)}</select></div>
          <div className="form-field"><label>Fecha de emisión *</label><input className="form-control" name="fecha_emision" type="date" defaultValue={hoy()} required /></div>
          <div className="form-field"><label>Fecha de vencimiento *</label><input className="form-control" name="fecha_vencimiento" type="date" defaultValue={hoy()} required /></div>
          <div className="form-field"><label>Monto total del documento (CLP) *</label><input className="form-control" name="monto_total" type="number" min="1" step="1" required placeholder="150000" /></div>
          <div className="form-field"><label>Concepto *</label><input className="form-control" name="concepto" maxLength="240" required placeholder="Mantención preventiva" /></div>
        </div>
        <button className="btn primary" disabled={guardando || !clientes.length} type="submit">{guardando ? 'Guardando...' : 'Registrar documento'}</button>
      </form>
    </div>}

    <div className="card fin-panel"><div className="page-heading"><h3>Documentos registrados</h3><span className="helper">Hasta 250 documentos recientes</span></div>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Referencia</th><th>Cliente</th><th>Total</th><th>Cobrado</th><th>Saldo</th><th>Situación</th><th>Acciones</th></tr></thead><tbody>
        {documentos.map(d => <tr key={d.id}><td><strong>{d.numero_referencia}</strong><small>{d.tipo_documento} · vence {d.fecha_vencimiento}</small></td>
          <td>{d.cliente_nombre}</td><td>{money(d.monto_total)}</td><td>{money(d.monto_cobrado)}</td><td>{money(d.saldo_pendiente)}</td>
          <td><span className="tag">{d.situacion}</span></td><td><div className="fin-acciones">
            {d.estado === 'Vigente' && <button type="button" className="btn tiny ghost" onClick={() => seleccionarDocumento(d)}>{Number(seleccion) === Number(d.id) ? 'Seleccionado' : 'Ver / Cobrar'}</button>}
            {d.estado === 'Vigente' && Number(d.monto_cobrado) === 0 && <button type="button" className="btn tiny subtle" onClick={() => setAnulacion(d.id)}>Anular</button>}
          </div></td></tr>)}
      </tbody></table></div>
      {!documentos.length && !cargando && <p className="helper">Todavía no se registran documentos de venta.</p>}
    </div>

    {anulacion && <div className="card fin-panel fin-confirmar" role="alertdialog" aria-label="Confirmar anulación">
      <h3>¿Anular el documento {documentos.find(d => d.id === anulacion)?.numero_referencia}?</h3>
      <p>Se conservará en el historial. Esta acción solo está permitida si no hay cobros registrados.</p>
      <div className="fin-acciones"><button type="button" className="btn ghost" onClick={() => setAnulacion(null)} disabled={guardando}>Cancelar</button><button type="button" className="btn primary" disabled={guardando} onClick={() => confirmarAnulacion(documentos.find(d => d.id === anulacion))}>{guardando ? 'Anulando...' : 'Confirmar anulación'}</button></div>
    </div>}

    {documentoElegido && <div className="card fin-panel" id="fin-cobro-panel"><div className="page-heading"><div><h3>Cobros de {documentoElegido.numero_referencia}</h3><p className="helper">Saldo por cobrar: <strong>{money(documentoElegido.saldo_pendiente)}</strong></p></div><button className="btn ghost" type="button" onClick={() => seleccionarDocumento(null)}>Cerrar</button></div>
      {documentoElegido.saldo_pendiente > 0 && documentoElegido.estado === 'Vigente' && <form onSubmit={registrarPago}>
        <div className="form-grid">
          <div className="form-field"><label>Monto a registrar (CLP) *</label><input className="form-control" name="monto" type="number" min="1" step="1" max={documentoElegido.saldo_pendiente} required onChange={() => { pagoToken.current = nuevoUUID(); }} /></div>
          <div className="form-field"><label>Fecha del pago *</label><input className="form-control" name="fecha_pago" type="date" defaultValue={hoy()} required onChange={() => { pagoToken.current = nuevoUUID(); }}/></div>
          <div className="form-field"><label>Medio de pago *</label><select className="form-control" name="medio_pago" defaultValue="Transferencia" onChange={() => { pagoToken.current = nuevoUUID(); }}><option>Transferencia</option><option>Efectivo</option><option>Tarjeta</option><option>Cheque</option><option>Otro</option></select></div>
          <div className="form-field"><label>Referencia del pago (opcional)</label><input className="form-control" name="referencia" maxLength="120" placeholder="N° de transferencia" onChange={() => { pagoToken.current = nuevoUUID(); }}/></div>
        </div>
        <button className="btn primary" disabled={guardando} type="submit">{guardando ? 'Registrando...' : 'Registrar abono'}</button>
      </form>}
      {documentoElegido.saldo_pendiente === 0 && <div className="fin-nota">Este documento está completamente pagado.</div>}
      <h4 className="fin-historial-titulo">Historial de abonos</h4>
      {pagos.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Fecha</th><th>Importe</th><th>Medio</th><th>Referencia</th></tr></thead><tbody>{pagos.map(p => <tr key={p.id}><td>{p.fecha_pago}</td><td>{money(p.monto)}</td><td>{p.medio_pago}</td><td>{p.referencia || '—'}</td></tr>)}</tbody></table></div> : <p className="helper">Sin abonos registrados para este documento.</p>}
    </div>}
  </section>;
}
