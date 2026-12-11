import React, { useEffect, useMemo, useState } from 'react';
import { puedeGestionarPagos, rolDesdeSesion } from '../../access.js';
import { useAuthStore } from '../../stores/useAuthStore';
import { useCuentaPago } from '../../useCuentaPago.js';
import { mensajePago } from '../../services/contratoPagos.js';
import {
  getPagosDocumentoCompra,
  registrarPagoCompra,
  anularPagoCompra,
} from '../../services/pagosComprasApi';
import './pagos-compras-panel.css';

const clp = (n) =>
  new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(n);

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const pagoInicial = () => ({
  tipo_pago: 'ABONO',
  monto: '',
  fecha_pago: hoy(),
  medio_pago: 'TRANSFERENCIA',
  referencia_comprobante: '',
});

export default function PagosComprasPanel({ documentos, cargandoDocumentos, errorDocumentos, recargarDocumentos }) {
  const sesion = useAuthStore((state) => state.session);
  const puedeGestionar = puedeGestionarPagos(rolDesdeSesion(sesion));

  const opciones = useMemo(
    () => documentos.filter((d) => ['Factura', 'Boleta'].includes(d.tipo_documento)),
    [documentos]
  );

  const [idPreferido, setIdPreferido] = useState('');
  const documento = opciones.find((d) => String(d.id) === idPreferido) ?? opciones[0];
  const id = documento ? String(documento.id) : null;
  const detalle = useCuentaPago(id, getPagosDocumentoCompra);
  const { cuenta: resumen, guardando } = detalle;
  const cargando = detalle.estado === 'cargando';
  const puedeOperar = puedeGestionar && detalle.estado === 'lista' && !guardando && !cargandoDocumentos && !errorDocumentos;
  const [buscarDocumento, setBuscarDocumento] = useState('');
  const [mostrarHistorial, setMostrarHistorial] = useState(false);

  const opcionesVisibles = useMemo(() => {
    const consulta = buscarDocumento.toLocaleLowerCase('es-CL').trim();
    return opciones.filter(
      (d) =>
        String(d.id) === String(id) ||
        [d.folio, d.tipo_documento, d.id].some((valor) =>
          String(valor || '').toLocaleLowerCase('es-CL').includes(consulta)
        )
    );
  }, [buscarDocumento, id, opciones]);

  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [pago, setPago] = useState(pagoInicial);
  const [anulandoId, setAnulandoId] = useState(null);
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    setOk('');
    setError('');
    setMostrarHistorial(false);
    setAnulandoId(null);
    setMotivo('');
    setPago(pagoInicial());
  }, [id]);

  function actualizarTodo() {
    detalle.actualizar();
    recargarDocumentos();
  }

  async function registrar(e) {
    e.preventDefault();
    if (!puedeOperar) return;
    const esTotal = pago.tipo_pago === 'PAGO_TOTAL';
    const monto = esTotal ? resumen.saldo_pendiente : Number(pago.monto);
    if (!Number.isSafeInteger(monto) || monto <= 0 || monto > resumen.saldo_pendiente) {
      setError('Ingresa un monto positivo que no supere el saldo pendiente.');
      return;
    }
    const resultado = await detalle.ejecutar(resumen, () => {
      setError('');
      setOk('');
      return registrarPagoCompra(id, {
        tipo_pago: pago.tipo_pago,
        monto,
        fecha_pago: pago.fecha_pago,
        medio_pago: pago.medio_pago,
        referencia_comprobante: pago.referencia_comprobante.trim() || null,
      });
    }, {
      confirmar: () => window.confirm(
        `¿Confirmas el ${esTotal ? 'pago total' : 'abono'} de ${clp(monto)} para el documento #${id} (${documento.folio})?`
      ),
      recargarListado: recargarDocumentos,
    });
    if (resultado?.aplicada) {
      setPago(pagoInicial());
      setOk(`Pago registrado en el documento #${id}.`);
    } else if (resultado) {
      setError(mensajePago(resultado.error, true));
    }
  }

  async function anular(pagoId) {
    if (!puedeOperar || anulandoId !== pagoId || motivo.trim().length < 5 ||
        !resumen.pagos.some((p) => p.id === pagoId && p.estado === 'ACTIVO')) return;
    const resultado = await detalle.ejecutar(resumen, () => {
      setError('');
      setOk('');
      setAnulandoId(null);
      return anularPagoCompra(pagoId, motivo.trim());
    }, { recargarListado: recargarDocumentos });
    if (resultado?.aplicada) setOk('Pago anulado. Su importe se restituyó al saldo pendiente.');
    else if (resultado) setError(mensajePago(resultado.error, true));
  }

  if (!sesion) return null;

  return (
    <section className="omega-pagos-compras">
      <div className="opc-top">
        <div>
          <h3>Pagos a proveedores</h3>
          <p>Abonos y saldo de facturas y boletas. Registros internos con bitácora de auditoría.</p>
        </div>
        <button type="button" onClick={actualizarTodo} disabled={cargando || guardando || cargandoDocumentos} className="opc-btn">
          Actualizar
        </button>
      </div>

      {errorDocumentos && <p role="alert" className="opc-error">No se pudo actualizar el listado de documentos. {errorDocumentos}</p>}
      {cargandoDocumentos && <p role="status">Consultando documentos de compra…</p>}
      {opciones.length === 0 && !cargandoDocumentos && !errorDocumentos && (
        <p>No hay facturas o boletas disponibles para consultar.</p>
      )}
      {id !== null && (
        <>
          <label className="opc-field opc-buscar-documento">
            Buscar factura o boleta
            <input
              type="search"
              placeholder="Folio, número o tipo de documento"
              value={buscarDocumento}
              onChange={(e) => setBuscarDocumento(e.target.value)}
            />
          </label>

          <label className="opc-field">
            Documento de compra
            <select
              value={id}
              disabled={guardando}
              onChange={(e) => {
                if (e.target.value !== id && detalle.permitirCambio()) setIdPreferido(e.target.value);
              }}
            >
              {opcionesVisibles.map((d) => (
                <option key={d.id} value={d.id}>
                  #{d.id} · {d.tipo_documento} {d.folio}
                  {!cargandoDocumentos && !errorDocumentos && Number.isSafeInteger(d.total_final)
                    ? ` · ${clp(d.total_final)}` : ''}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p role="alert" className="opc-error">
              {error}
            </p>
          )}
          {ok && (
            <p role="status" className="opc-ok">
              {ok}
            </p>
          )}
          {detalle.estado === 'error' && (
            <p role="alert" className="opc-error">No se pudo consultar el saldo y el historial del documento. {mensajePago(detalle.error)}</p>
          )}
          {detalle.estado === 'ausente' && <p role="status">El documento seleccionado ya no está disponible.</p>}

          {cargando ? (
            <p role="status">Consultando cuenta por pagar…</p>
          ) : (
            resumen && (
              <>
                <div className="opc-kpis">
                  <div>
                    <small>Total del documento</small>
                    <strong>{clp(resumen.total_final)}</strong>
                  </div>
                  <div>
                    <small>Pagado</small>
                    <strong>{clp(resumen.total_pagado)}</strong>
                  </div>
                  <div>
                    <small>Saldo pendiente</small>
                    <strong>{clp(resumen.saldo_pendiente)}</strong>
                  </div>
                  <div>
                    <small>Estado</small>
                    <strong>
                      {resumen.esta_vencido
                        ? 'Vencido'
                        : { PENDIENTE: 'Pendiente', ABONADA: 'Abonada', PAGADA: 'Pagada' }[
                            resumen.estado_pago
                          ] || resumen.estado_pago}
                    </strong>
                  </div>
                </div>

                {resumen.fecha_vencimiento && (
                  <p className="helper">Vencimiento del documento: {resumen.fecha_vencimiento}</p>
                )}
                {resumen.saldo_pendiente === 0 && <p className="helper">Este documento no tiene saldo pendiente.</p>}
                {guardando && <p role="status">Procesando operación de pago…</p>}

                {puedeGestionar && resumen.saldo_pendiente > 0 && (
                  <form className="opc-form" onSubmit={registrar}>
                    <h4>Registrar pago</h4>
                    <div className="opc-grid">
                      <label>
                        Tipo
                        <select
                          value={pago.tipo_pago}
                          disabled={!puedeOperar}
                          onChange={(e) => setPago({ ...pago, tipo_pago: e.target.value, monto: '' })}
                        >
                          <option value="ABONO">Abono parcial</option>
                          <option value="PAGO_TOTAL">Pago total</option>
                        </select>
                      </label>
                      <label>
                        Monto (CLP)
                        <input
                          type="number"
                          min="1"
                          max={resumen.saldo_pendiente}
                          step="1"
                          required
                          value={pago.tipo_pago === 'PAGO_TOTAL' ? resumen.saldo_pendiente : pago.monto}
                          readOnly={pago.tipo_pago === 'PAGO_TOTAL'}
                          disabled={!puedeOperar}
                          onChange={(e) => setPago({ ...pago, monto: e.target.value })}
                        />
                      </label>
                      <label>
                        Fecha
                        <input
                          type="date"
                          required
                          value={pago.fecha_pago}
                          disabled={!puedeOperar}
                          onChange={(e) => setPago({ ...pago, fecha_pago: e.target.value })}
                        />
                      </label>
                      <label>
                        Medio de pago
                        <select
                          value={pago.medio_pago}
                          disabled={!puedeOperar}
                          onChange={(e) => setPago({ ...pago, medio_pago: e.target.value })}
                        >
                          <option value="TRANSFERENCIA">Transferencia</option>
                          <option value="EFECTIVO">Efectivo</option>
                          <option value="CHEQUE">Cheque</option>
                          <option value="TARJETA">Tarjeta</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      Referencia bancaria o boleta (opcional)
                      <input
                        maxLength={100}
                        value={pago.referencia_comprobante}
                        disabled={!puedeOperar}
                        onChange={(e) =>
                          setPago({ ...pago, referencia_comprobante: e.target.value })
                        }
                        placeholder="Ej. transferencia 123456"
                      />
                    </label>
                    <button type="submit" className="opc-btn opc-primary" disabled={!puedeOperar}>
                      {guardando ? 'Registrando…' : 'Confirmar pago'}
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  className="opc-btn opc-historial-toggle"
                  aria-expanded={mostrarHistorial}
                  onClick={() => setMostrarHistorial((v) => !v)}
                >
                  {mostrarHistorial
                    ? 'Ocultar historial'
                    : `Ver historial (${resumen.pagos.length})`}
                </button>

                {mostrarHistorial && (
                  <div className="opc-historial-contenido">
                    {!resumen.pagos.length ? (
                      <p>Aún no hay pagos registrados.</p>
                    ) : (
                      <div className="opc-table-wrap omega-scroll-region" role="region" aria-label="Historial de pagos a proveedores" tabIndex={0}>
                        <table className="opc-table">
                          <thead>
                            <tr>
                              <th>Fecha</th>
                              <th>Monto</th>
                              <th>Medio</th>
                              <th>Referencia</th>
                              <th>Estado</th>
                              <th>Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {resumen.pagos.map((item) => (
                              <tr key={item.id}>
                                <td>{item.fecha_pago}</td>
                                <td>{clp(item.monto)}</td>
                                <td>{item.medio_pago}</td>
                                <td>{item.referencia_comprobante || '—'}</td>
                                <td>
                                  {item.estado === 'ACTIVO'
                                    ? 'Vigente'
                                    : item.estado === 'ANULADO'
                                      ? 'Anulado'
                                      : item.estado}
                                </td>
                                <td>
                                  {puedeGestionar && item.estado === 'ACTIVO' && (
                                    <button
                                      type="button"
                                      className="opc-btn omega-danger"
                                      disabled={!puedeOperar}
                                      onClick={() => {
                                        setAnulandoId(item.id);
                                        setMotivo('');
                                      }}
                                    >
                                      Anular
                                    </button>
                                  )}
                                  {puedeGestionar && item.estado === 'ACTIVO' && anulandoId === item.id && (
                                    <div className="opc-void">
                                      <p>Se anulará el pago de {clp(item.monto)} del documento #{id} y su importe volverá al saldo pendiente.</p>
                                      <label>
                                        Motivo de anulación (mín. 5 caracteres)
                                        <input
                                          value={motivo}
                                          disabled={!puedeOperar}
                                          maxLength={500}
                                          onChange={(e) => setMotivo(e.target.value)}
                                        />
                                      </label>
                                      <button
                                        type="button"
                                        className="opc-btn omega-danger"
                                        disabled={!puedeOperar || motivo.trim().length < 5}
                                        onClick={() => anular(item.id)}
                                      >
                                        Confirmar anulación
                                      </button>
                                      <button
                                        type="button"
                                        className="opc-btn"
                                        onClick={() => setAnulandoId(null)}
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
        </>
      )}
    </section>
  );
}