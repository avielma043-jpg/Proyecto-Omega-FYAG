import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { puedeGestionarPagos, rolDesdeSesion } from './access.js';
import { useAuthStore } from './stores/useAuthStore.js';
import { useCuentaPago } from './useCuentaPago.js';
import { mensajePago } from './services/contratoPagos.js';
import ObrasParaCobrar from './ObrasParaCobrar';
import { money } from './data';
import { getObrasParaCobrar } from './services/obrasCobranzaApi';
import {
  getCuentaYPagosObra,
  registrarPagoObra,
  anularPagoObra,
} from './services/finanzasCobrosApi';
import './finanzas-cobros.css';

const hoy = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
};

export default function FinanzasCobrosReal({ obraInicial = null, onAprobar, aprobando, ultimaAprobacion }) {
  const role = useAuthStore((state) => rolDesdeSesion(state.session));
  const puedeGestionar = puedeGestionarPagos(role);

  const [cuentasObras, setCuentasObras] = useState([]);
  const [refrescarPendientes, setRefrescarPendientes] = useState(0);
  const [obraSeleccionadaId, setObraSeleccionadaId] = useState(obraInicial);
  const itemElegido = cuentasObras.find((item) => item.id === obraSeleccionadaId);
  const detalle = useCuentaPago(itemElegido?.id ?? null, getCuentaYPagosObra);
  const { cuenta: detalleCuenta, guardando } = detalle;
  const puedeOperar = puedeGestionar && detalle.estado === 'lista' && !guardando;
  const [tipoPago, setTipoPago] = useState('ABONO');
  const [montoPago, setMontoPago] = useState('');
  const [anulandoPagoId, setAnulandoPagoId] = useState(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');
  const [estadoListado, setEstadoListado] = useState('cargando');
  const cargando = estadoListado === 'cargando';
  const [errorListado, setErrorListado] = useState('');
  const solicitudListado = useRef(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const actualizar = useCallback(async () => {
    const solicitud = {};
    solicitudListado.current = solicitud;
    setEstadoListado('cargando');
    setErrorListado('');
    try {
      const listaCuentas = await getObrasParaCobrar();
      if (solicitudListado.current !== solicitud) return;
      setCuentasObras(listaCuentas);
      setEstadoListado('lista');
    } catch (e) {
      if (solicitudListado.current !== solicitud) return;
      setErrorListado(mensajePago(e));
      setEstadoListado('error');
    }
  }, []);

  function actualizarTodo() {
    setRefrescarPendientes((v) => v + 1);
    detalle.actualizar();
    actualizar();
  }

  useEffect(() => {
    actualizar();
    return () => { solicitudListado.current = null; };
  }, [actualizar, ultimaAprobacion]);

  const resumenKpis = useMemo(() => {
    let facturado = 0;
    let cobrado = 0;
    let pendiente = 0;
    let vencido = 0;

    for (const item of cuentasObras) {
      const c = item.cuenta;
      facturado += c.monto_total;
      cobrado += c.total_abonado;
      pendiente += c.saldo_pendiente;
      if (c.esta_vencida && c.saldo_pendiente > 0) {
        vencido += c.saldo_pendiente;
      }
    }
    return { facturado, cobrado, pendiente, vencido };
  }, [cuentasObras]);

  function seleccionarObra(obraId) {
    if (obraId === obraSeleccionadaId || !detalle.permitirCambio()) return;
    setObraSeleccionadaId(obraId);
    setTipoPago('ABONO');
    setMontoPago('');
    setAnulandoPagoId(null);
    setMotivoAnulacion('');
    setError('');
    setAviso('');
  }

  async function handleRegistrarPago(event) {
    event.preventDefault();
    if (!puedeOperar || !itemElegido) return;
    const datos = new FormData(event.currentTarget);
    const esTotal = tipoPago === 'PAGO_TOTAL';
    const monto = esTotal ? detalleCuenta.saldo_pendiente : Number(montoPago);

    if (!Number.isSafeInteger(monto) || monto <= 0 || monto > detalleCuenta.saldo_pendiente) {
      setError(`El monto debe estar entre $1 y ${money(detalleCuenta.saldo_pendiente)}.`);
      return;
    }

    const resultado = await detalle.ejecutar(detalleCuenta, () => {
      setError('');
      setAviso('');
      return registrarPagoObra(itemElegido.id, {
        tipo_pago: tipoPago,
        monto,
        fecha_pago: String(datos.get('fecha_pago')),
        medio_pago: String(datos.get('medio_pago')),
        referencia_comprobante: String(datos.get('referencia_comprobante') || '').trim() || null,
      });
    }, {
      confirmar: () => window.confirm(
        `¿Confirmas el ${esTotal ? 'pago total' : 'abono'} de ${money(monto)} para la obra #${itemElegido.id} (${itemElegido.cliente_nombre})?`
      ),
      recargarListado: actualizar,
    });
    if (resultado?.aplicada) {
      setAviso(`Pago de ${money(monto)} registrado en la obra #${itemElegido.id}.`);
      setTipoPago('ABONO');
      setMontoPago('');
    } else if (resultado) {
      setError(mensajePago(resultado.error, true));
    }
  }

  async function handleAnularPago(pagoId) {
    if (!puedeOperar || !itemElegido || anulandoPagoId !== pagoId ||
        !detalleCuenta.pagos.some((p) => p.id === pagoId && p.estado === 'ACTIVO')) return;
    if (motivoAnulacion.trim().length < 5) {
      setError('Debes indicar un motivo de anulación de al menos 5 caracteres.');
      return;
    }

    const resultado = await detalle.ejecutar(detalleCuenta, () => {
      setError('');
      setAviso('');
      setAnulandoPagoId(null);
      return anularPagoObra(pagoId, motivoAnulacion.trim());
    }, { recargarListado: actualizar });
    if (resultado?.aplicada) setAviso(`Pago #${pagoId} anulado. Su importe se restituyó al saldo pendiente.`);
    else if (resultado) setError(mensajePago(resultado.error, true));
  }

  return (
    <section className="fin-seccion">
      <div className="page-heading fin-cabecera">
        <p className="helper">
          Control de cuentas por cobrar por obra, abonos parciales y anulaciones auditadas.
        </p>
        <div className="page-actions">
          <button
            type="button"
            className="btn ghost"
            disabled={guardando || cargando || detalle.estado === 'cargando'}
            onClick={actualizarTodo}
          >
            {cargando ? 'Actualizando...' : 'Actualizar cobros'}
          </button>
        </div>
      </div>

      <div className="fin-nota">
        <strong>Importante:</strong> los cobros corresponden a cuentas internas asociadas a presupuestos aprobados; no emiten DTE ante el SII.
      </div>

      {error && (
        <div role="alert" className="error-banner fin-mensaje">
          {error}
        </div>
      )}
      {aviso && (
        <div role="status" className="success-banner fin-mensaje">
          {aviso}
        </div>
      )}
      {guardando && <p role="status" className="helper">Procesando operación de cobro…</p>}

      <div className="fin-indicadores">
        {[
          ['Facturado en cuentas', money(resumenKpis.facturado)],
          ['Cobrado acumulado', money(resumenKpis.cobrado)],
          ['Pendiente de cobro', money(resumenKpis.pendiente)],
          ['Saldo vencido', money(resumenKpis.vencido)],
        ].map(([titulo, valor]) => (
          <div key={titulo} className="card fin-indicador">
            <small>{titulo}</small>
            <strong>{estadoListado === 'lista' && cuentasObras.length > 0 ? valor : '—'}</strong>
          </div>
        ))}
      </div>

      {onAprobar && (
        <ObrasParaCobrar
          onAprobar={onAprobar}
          aprobando={aprobando}
          ultimaAprobacion={ultimaAprobacion}
          refreshTick={refrescarPendientes}
        />
      )}

      <div className="card fin-panel">
        <div className="page-heading">
          <h3>Cuentas por cobrar de obras</h3>
          {estadoListado === 'lista' && <span className="helper">{cuentasObras.length} cuenta(s) registrada(s)</span>}
        </div>

        {cargando && <p role="status" className="helper">Consultando cuentas por cobrar…</p>}
        {errorListado && <p role="alert" className="error-banner fin-mensaje">No se pudo cargar el listado de cuentas. {errorListado}</p>}
        {estadoListado === 'lista' && cuentasObras.length > 0 && (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Obra</th>
                  <th>Cliente</th>
                  <th>Total c/IVA</th>
                  <th>Cobrado</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {cuentasObras.map((item) => {
                  const c = item.cuenta;
                  const estaVencida = Boolean(c.esta_vencida && Number(c.saldo_pendiente) > 0);
                  const etiquetaEstado = estaVencida
                    ? 'Vencida'
                    : { PENDIENTE: 'Pendiente', ABONADA: 'Abonada', PAGADA: 'Pagada' }[c.estado] ||
                      c.estado;

                  return (
                    <tr key={item.id}>
                      <td>
                        <strong>
                          Obra #{item.id} · {item.tipo_servicio}
                        </strong>
                        <small>
                          {c.fecha_vencimiento ? `Vence ${c.fecha_vencimiento}` : 'Sin vencimiento'}
                        </small>
                      </td>
                      <td>
                        {item.cliente_nombre}
                        {item.cliente_rut ? ` (${item.cliente_rut})` : ''}
                      </td>
                      <td>{money(c.monto_total)}</td>
                      <td>{money(c.total_abonado)}</td>
                      <td>{money(c.saldo_pendiente)}</td>
                      <td>
                        <span className="tag">{etiquetaEstado}</span>
                      </td>
                      <td>
                        <div className="fin-acciones">
                          <button
                            type="button"
                            className="btn tiny ghost"
                            disabled={guardando}
                            onClick={() => seleccionarObra(item.id)}
                          >
                            {Number(obraSeleccionadaId) === Number(item.id)
                              ? 'Seleccionada'
                              : (puedeGestionar ? 'Ver / Cobrar' : 'Ver cuenta')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {estadoListado === 'lista' && !cuentasObras.length && (
          <p className="helper">
            Aún no hay cuentas por cobrar generadas. Aprueba un presupuesto para abrir su cuenta.
          </p>
        )}
      </div>

      {estadoListado === 'lista' && obraSeleccionadaId !== null && !itemElegido && (
        <p role="status" className="helper">La obra #{obraSeleccionadaId} no tiene una cuenta disponible para consultar.</p>
      )}
      {itemElegido && (
        <div className="card fin-panel" id="fin-cobro-panel">
          <div className="page-heading">
            <div>
              <h3>
                Cobros de Obra #{itemElegido.id} ({itemElegido.cliente_nombre})
              </h3>
              {detalleCuenta && <p className="helper">
                Total cuenta: <strong>{money(detalleCuenta.monto_total)}</strong> · Saldo por cobrar:{' '}
                <strong>{money(detalleCuenta.saldo_pendiente)}</strong>
              </p>}
            </div>
            <button className="btn ghost" type="button" disabled={guardando} onClick={() => seleccionarObra(null)}>
              Cerrar
            </button>
          </div>

          {detalle.estado === 'cargando' && <p role="status" className="helper">Consultando saldo e historial de la obra…</p>}
          {detalle.estado === 'ausente' && <p role="status" className="helper">La cuenta de esta obra ya no está disponible.</p>}
          {detalle.estado === 'error' && (
            <p role="alert" className="error-banner fin-mensaje">No se pudo consultar el saldo y el historial de la obra. {mensajePago(detalle.error)}</p>
          )}
          {puedeGestionar && detalleCuenta?.saldo_pendiente > 0 && (
            <form onSubmit={handleRegistrarPago}>
              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="cobro-tipo">Tipo de pago *</label>
                  <select
                    id="cobro-tipo"
                    className="form-control"
                    value={tipoPago}
                    disabled={!puedeOperar}
                    onChange={(e) => {
                      setTipoPago(e.target.value);
                      setMontoPago('');
                    }}
                  >
                    <option value="ABONO">Abono parcial</option>
                    <option value="PAGO_TOTAL">Pago total</option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="cobro-monto">Monto a registrar (CLP) *</label>
                  <input
                    className="form-control"
                    id="cobro-monto"
                    type="number"
                    min="1"
                    step="1"
                    max={detalleCuenta.saldo_pendiente}
                    value={tipoPago === 'PAGO_TOTAL' ? detalleCuenta.saldo_pendiente : montoPago}
                    readOnly={tipoPago === 'PAGO_TOTAL'}
                    disabled={!puedeOperar}
                    onChange={(e) => setMontoPago(e.target.value)}
                    required
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="cobro-fecha">Fecha del pago *</label>
                  <input
                    className="form-control"
                    id="cobro-fecha"
                    name="fecha_pago"
                    type="date"
                    defaultValue={hoy()}
                    disabled={!puedeOperar}
                    required
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="cobro-medio">Medio de pago *</label>
                  <select className="form-control" id="cobro-medio" name="medio_pago" defaultValue="TRANSFERENCIA" disabled={!puedeOperar}>
                    <option value="TRANSFERENCIA">Transferencia Electrónica</option>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="CHEQUE">Cheque</option>
                    <option value="TARJETA">Tarjeta Débito/Crédito</option>
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="cobro-referencia">Referencia del comprobante (opcional)</label>
                  <input
                    className="form-control"
                    id="cobro-referencia"
                    name="referencia_comprobante"
                    disabled={!puedeOperar}
                    maxLength="100"
                    placeholder="N° de transferencia o cheque"
                  />
                </div>
              </div>

              <button className="btn primary" disabled={!puedeOperar} type="submit">
                {guardando ? 'Registrando...' : 'Registrar pago'}
              </button>
            </form>
          )}

          {detalleCuenta?.saldo_pendiente === 0 && (
            <div className="fin-nota">Esta cuenta se encuentra completamente pagada.</div>
          )}

          {detalleCuenta && <h4 className="fin-historial-titulo">Historial de pagos</h4>}
          {detalleCuenta?.pagos.length ? (
            <div className="table-scroll omega-scroll-region" role="region" aria-label="Historial de cobros" tabIndex={0}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Importe</th>
                    <th>Medio</th>
                    <th>Referencia</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {detalleCuenta.pagos.map((p) => (
                    <tr key={p.id}>
                      <td>{p.fecha_pago}</td>
                      <td>{p.tipo_pago === 'PAGO_TOTAL' ? 'Pago total' : 'Abono'}</td>
                      <td>{money(p.monto)}</td>
                      <td>{p.medio_pago}</td>
                      <td>{p.referencia_comprobante || '—'}</td>
                      <td>{p.estado === 'ACTIVO' ? 'Activo' : 'Anulado'}</td>
                      <td>
                        {puedeGestionar && p.estado === 'ACTIVO' && (
                          <button
                            type="button"
                            className="btn tiny danger"
                            disabled={!puedeOperar}
                            onClick={() => {
                              setAnulandoPagoId(p.id);
                              setMotivoAnulacion('');
                            }}
                          >
                            Anular
                          </button>
                        )}
                        {puedeGestionar && p.estado === 'ACTIVO' && anulandoPagoId === p.id && (
                          <div style={{ marginTop: 6 }}>
                            <p>Se anulará el pago de {money(p.monto)} de la obra #{itemElegido.id} y su importe volverá al saldo pendiente.</p>
                            <input
                              className="form-control"
                              aria-label="Motivo de anulación (mínimo 5 caracteres)"
                              placeholder="Motivo de anulación (mín. 5 caracteres)"
                              value={motivoAnulacion}
                              disabled={!puedeOperar}
                              maxLength={500}
                              onChange={(e) => setMotivoAnulacion(e.target.value)}
                            />
                            <div className="fin-acciones" style={{ marginTop: 4 }}>
                              <button
                                type="button"
                                className="btn tiny danger"
                                disabled={!puedeOperar || motivoAnulacion.trim().length < 5}
                                onClick={() => handleAnularPago(p.id)}
                              >
                                Confirmar anulación
                              </button>
                              <button
                                type="button"
                                className="btn tiny ghost"
                                onClick={() => setAnulandoPagoId(null)}
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            detalleCuenta && <p className="helper">Sin pagos registrados para esta obra.</p>
          )}
        </div>
      )}
    </section>
  );
}