import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from './services/apiClient';
import { money } from './data';
import { getClientes, getPresupuestos } from './services/finanzasApi';
import { impedimentoAprobacion } from './presupuestos.js';
import './obras-cobranza.css';

const vencimientoDefault = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function mensajeError(e) {
  const d = e?.response?.data;
  if (e?.response?.status === 403) return 'No tienes permiso para aprobar presupuestos y abrir cuentas.';
  if (e?.response?.status === 401) return 'La sesión venció; inicia sesión nuevamente.';
  if (typeof d?.detail === 'string') return d.detail;
  if (d && typeof d === 'object') {
    return Object.entries(d)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
      .join(' · ')
      .slice(0, 600);
  }
  return e?.message || 'No fue posible completar la operación.';
}

export default function ObrasParaCobrar({ onAprobar, aprobando, ultimaAprobacion, refreshTick = 0 }) {
  const [presupuestos, setPresupuestos] = useState([]);
  const [clientes, setClientes] = useState([]);
  const [tecnicos, setTecnicos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const consultaActual = useRef(null);
  const [seleccion, setSeleccion] = useState(null);
  const [tipoServicio, setTipoServicio] = useState('Mantención');
  const [tecnicoId, setTecnicoId] = useState('');
  const [fechaVencimiento, setFechaVencimiento] = useState(vencimientoDefault());
  const [error, setError] = useState('');
  const [errorCarga, setErrorCarga] = useState('');

  const cargar = useCallback(async () => {
    const consulta = {};
    consultaActual.current = consulta;
    setCargando(true);
    setErrorCarga('');
    try {
      const [pres, clis, tecResp] = await Promise.all([
        getPresupuestos(),
        getClientes(),
        apiClient.get('core/lookups/tecnicos/').catch(() => ({ data: [] })),
      ]);
      if (consultaActual.current !== consulta) return;
      const lista = Array.isArray(pres) ? pres : pres?.results;
      if (!Array.isArray(lista)) throw new Error('El servidor devolvió un listado de presupuestos incompleto.');
      setPresupuestos(lista);
      setClientes(Array.isArray(clis) ? clis : []);
      setTecnicos(Array.isArray(tecResp?.data) ? tecResp.data : []);
    } catch (e) {
      if (consultaActual.current === consulta) setErrorCarga(mensajeError(e));
    } finally {
      if (consultaActual.current === consulta) setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
    return () => { consultaActual.current = null; };
  }, [cargar, refreshTick, ultimaAprobacion]);

  const clientesMap = useMemo(
    () => new Map(clientes.map((c) => [Number(c.id), c.razon_social])),
    [clientes]
  );

  const pendientes = useMemo(
    () => presupuestos.filter((p) => p.estado === 'Pendiente' && p.id !== ultimaAprobacion?.presupuesto_id),
    [presupuestos, ultimaAprobacion]
  );

  const elegido = pendientes.find((p) => Number(p.id) === Number(seleccion)) || null;
  const requisitoAprobacion = impedimentoAprobacion(elegido);

  function preparar(pres) {
    if (aprobando || cargando || errorCarga || impedimentoAprobacion(pres)) return;
    setSeleccion(pres.id);
    setTipoServicio('Mantención');
    setTecnicoId('');
    setFechaVencimiento(vencimientoDefault());
    setError('');
  }

  async function aprobar(event) {
    event.preventDefault();
    if (!elegido || aprobando || cargando || errorCarga || requisitoAprobacion) return;
    setError('');
    try {
      const resultado = await onAprobar(elegido, {
        tipo_servicio: tipoServicio.trim(),
        tecnico_id: tecnicoId ? Number(tecnicoId) : null,
        fecha_vencimiento_cuenta: fechaVencimiento || null,
      });
      if (resultado) setSeleccion(null);
    } catch (e) {
      setError(`No se pudo aprobar el presupuesto. ${mensajeError(e)}`);
    }
  }

  return (
    <div
      className={`card oc-panel ${!cargando && pendientes.length === 0 ? 'oc-panel-empty' : ''}`}
      id="obras-pendientes-cobro"
    >
      <div className="page-heading oc-heading">
        <div>
          <h3>Presupuestos pendientes de aprobación y apertura de cuenta</h3>
          {pendientes.length > 0 && (
            <p className="helper">
              Al aprobar un presupuesto se crea automáticamente la Obra en ejecución y su Cuenta por Cobrar (con IVA 19 %).
            </p>
          )}
        </div>
      </div>

      {pendientes.length > 0 && (
        <div className="oc-count">
          <strong>{pendientes.length}</strong>
          <span>presupuesto(s) pendientes de aprobación</span>
        </div>
      )}

      {cargando && (
        <p className="helper" role="status">
          Consultando presupuestos pendientes...
        </p>
      )}
      {error && (
        <div role="alert" className="error-banner oc-alerta">
          {error}
        </div>
      )}
      {errorCarga && (
        <div role="alert" className="error-banner oc-alerta">
          No se pudo actualizar el listado de presupuestos pendientes. {errorCarga}
        </div>
      )}

      {!cargando && !errorCarga && pendientes.length === 0 && (
        <p className="helper">No hay presupuestos pendientes de aprobación.</p>
      )}

      {pendientes.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Presupuesto</th>
                <th>Cliente</th>
                <th>Neto</th>
                <th>Total c/IVA</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {pendientes.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>#{p.id}</strong>
                  </td>
                  <td>{clientesMap.get(Number(p.id_cliente)) || `Cliente #${p.id_cliente}`}</td>
                  <td>{money(p.precio_venta_neto)}</td>
                  <td>{money(p.monto_total)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn primary tiny"
                      disabled={aprobando || cargando || !!errorCarga || !!impedimentoAprobacion(p)}
                      onClick={() => preparar(p)}
                    >
                      {Number(seleccion) === Number(p.id) ? 'Seleccionado' : 'Aprobar y abrir cuenta'}
                    </button>
                    {impedimentoAprobacion(p) && <p className="helper">{impedimentoAprobacion(p)}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {elegido && (
        <form className="oc-formulario" onSubmit={aprobar}>
          <h4>Aprobar presupuesto #{elegido.id} y generar Obra + Cuenta por Cobrar</h4>
          <p className="helper">
            Cliente:{' '}
            <strong>
              {clientesMap.get(Number(elegido.id_cliente)) || `Cliente #${elegido.id_cliente}`}
            </strong>{' '}
            · Monto cuenta (c/IVA): <strong>{money(elegido.monto_total)}</strong>.
          </p>
          <div className="form-grid">
            <div className="form-field">
              <label>Tipo de servicio *</label>
              <select
                className="form-control"
                value={tipoServicio}
                onChange={(e) => setTipoServicio(e.target.value)}
                required
              >
                <option value="Mantención">Mantención</option>
                <option value="Emergencia">Emergencia</option>
                <option value="Proyecto">Proyecto</option>
                <option value="Climatización">Climatización</option>
              </select>
            </div>
            <div className="form-field">
              <label>Técnico asignado (opcional)</label>
              <select
                className="form-control"
                value={tecnicoId}
                onChange={(e) => setTecnicoId(e.target.value)}
              >
                <option value="">Sin asignar por ahora</option>
                {tecnicos.map((t) => (
                  <option key={t.id_usuario} value={t.id_usuario}>
                    {`${t.first_name || ''} ${t.last_name || ''}`.trim() || t.username} ({t.rut})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Vencimiento de cuenta por cobrar</label>
              <input
                className="form-control"
                type="date"
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
              />
            </div>
          </div>
          <div className="oc-botones">
            <button
              type="button"
              className="btn ghost"
              disabled={aprobando}
              onClick={() => setSeleccion(null)}
            >
              Cancelar
            </button>
            <button className="btn primary" disabled={aprobando || cargando || !!errorCarga || !!requisitoAprobacion} type="submit">
              {aprobando ? 'Aprobando...' : 'Confirmar aprobación y crear cuenta'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}