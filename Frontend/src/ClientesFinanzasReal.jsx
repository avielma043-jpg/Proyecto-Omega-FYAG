import React, { useCallback, useEffect, useMemo, useState } from "react";
import FinanzasCobrosReal from './FinanzasCobrosReal';
import CotizadorInteligente from './components/obras/CotizadorInteligente';
import { Stat, Tag } from "./ui";
import { money } from "./data";
import {
  getClientes, createCliente, getPresupuestos, createPresupuesto, updatePresupuesto
} from "./services/finanzasApi";

function asList(data) {
  if (Array.isArray(data)) return { items: data, count: data.length };
  if (Array.isArray(data?.results)) return { items: data.results, count: Number(data.count ?? data.results.length) };
  throw new Error("Formato inesperado en la respuesta del servidor.");
}

function errorText(err) {
  if (err?.response?.status === 403) return "No tienes permisos para consultar o modificar este módulo.";
  if (err?.response?.status === 401) return "Tu sesión venció. Inicia sesión nuevamente.";
  const data = err?.response?.data;
  if (typeof data?.detail === "string") return data.detail;
  if (typeof data?.errores === "string") return data.errores;
  if (data && typeof data === "object") {
    return Object.entries(data).map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`).join(" | ");
  }
  return err?.message || "No fue posible comunicarse con Django.";
}

const ESTADOS = ["Pendiente", "Aprobado", "Rechazado"];

export default function ClientesFinanzasReal() {
  const [clientes, setClientes] = useState(null);
  const [cotizadorId, setCotizadorId] = useState(null);
  const [presupuestos, setPresupuestos] = useState(null);
  const [errores, setErrores] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [showCliente, setShowCliente] = useState(false);
  const [showPresupuesto, setShowPresupuesto] = useState(false);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  const actualizar = useCallback(async () => {
    setLoading(true);
    const [c, p] = await Promise.allSettled([getClientes(), getPresupuestos()]);
    const nextErrors = {};
    if (c.status === "fulfilled") {
      try { setClientes(asList(c.value)); } catch (e) { setClientes(null); nextErrors.clientes = errorText(e); }
    } else { setClientes(null); nextErrors.clientes = errorText(c.reason); }
    if (p.status === "fulfilled") {
      try { setPresupuestos(asList(p.value)); } catch (e) { setPresupuestos(null); nextErrors.presupuestos = errorText(e); }
    } else { setPresupuestos(null); nextErrors.presupuestos = errorText(p.reason); }
    setErrores(nextErrors);
    setLoading(false);
  }, []);

  useEffect(() => { actualizar(); }, [actualizar]);

  const lookup = useMemo(() => new Map((clientes?.items || []).map(c => [Number(c.id), c.razon_social])), [clientes]);
  const pendientes = presupuestos?.items.filter(p => p.estado === "Pendiente") ?? [];
  const aprobados = presupuestos?.items.filter(p => p.estado === "Aprobado") ?? [];
  const totalAprobado = aprobados.reduce((sum, p) => sum + Number(p.monto_total || 0), 0);

  async function submitCliente(e) {
    e.preventDefault();
    if (saving) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const payload = {
      rut: String(data.get("rut") || "").trim().toUpperCase(),
      razon_social: String(data.get("razon_social") || "").trim(),
      giro: String(data.get("giro") || "").trim(),
    };
    if (!/^\d{7,8}-[\dK]$/.test(payload.rut)) {
      setFormError("El RUT debe tener el formato 12345678-9 o 1234567-K."); return;
    }
    setSaving(true); setFormError(""); setNotice("");
    try {
      const nuevo = await createCliente(payload);
      setNotice(`Cliente #${nuevo.id} registrado correctamente.`);
      setShowCliente(false);
      await actualizar();
    } catch (err) { setFormError(errorText(err)); }
    finally { setSaving(false); }
  }

  async function submitPresupuesto(e) {
    e.preventDefault();
    if (saving) return;
    const form = new FormData(e.currentTarget);
    const id_cliente = Number(form.get("id_cliente"));
    const monto_total = Number(form.get("monto_total"));
    if (!Number.isInteger(id_cliente) || id_cliente <= 0 || !Number.isSafeInteger(monto_total) || monto_total < 0) {
      setFormError("Selecciona un cliente e ingresa un monto válido en pesos chilenos."); return;
    }
    setSaving(true); setFormError(""); setNotice("");
    try {
      const nuevo = await createPresupuesto({ id_cliente, monto_total, estado: "Pendiente" });
      setNotice(`Presupuesto #${nuevo.id} registrado como Pendiente.`);
      setShowPresupuesto(false);
      await actualizar();
    } catch (err) { setFormError(errorText(err)); }
    finally { setSaving(false); }
  }

  async function cambiarEstado(id, estado) {
    if (saving || editingId != null) return;
    if (!window.confirm(`¿Cambiar el presupuesto #${id} a ${estado}?`)) return;
    setEditingId(id); setNotice(""); setFormError("");
    try {
      await updatePresupuesto(id, { estado });
      setNotice(`Presupuesto #${id} actualizado a ${estado}.`);
      await actualizar();
    } catch (err) { setFormError(errorText(err)); }
    finally { setEditingId(null); }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">PROYECTO OMEGA / DATOS REALES</div>
          <h2 className="page-title">Clientes y Finanzas</h2>
          <p className="page-description">Clientes mandantes y presupuestos almacenados en Django y PostgreSQL.</p>
        </div>
        <div className="page-actions"><button className="btn ghost" onClick={actualizar} disabled={loading} type="button">{loading ? "Actualizando..." : "Actualizar"}</button></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Alcance actual de Finanzas</strong>
        <p className="helper">El backend permite gestionar clientes y presupuestos. La cobranza y las facturas de venta aún no tienen una API disponible; no se muestran cobros simulados como reales.</p>
      </div>
      {notice && <div className="card" role="status" style={{ color: "#0b8d60", marginBottom: 16 }}>{notice}</div>}
      {formError && <div className="card" role="alert" style={{ color: "#b32433", marginBottom: 16 }}>{formError}</div>}
      {Object.entries(errores).map(([name, err]) => <div className="card" role="alert" key={name} style={{ marginBottom: 12, color: "#b32433" }}>Error en {name}: {err}</div>)}

      <div className="stat-grid">
        <Stat title="Clientes" value={clientes ? clientes.count : "—"} meta="Mandantes registrados" icon="♙"/>
        <Stat title="Presupuestos" value={presupuestos ? presupuestos.count : "—"} meta="Documentos registrados" icon="▤" accent="#12a278"/>
        <Stat title="Pendientes" value={presupuestos ? pendientes.length : "—"} meta="Presupuestos pendientes cargados" icon="!" accent="#ec9a25"/>
        <Stat title="Monto aprobado" value={presupuestos ? money(totalAprobado) : "—"} meta="Presupuestos aprobados cargados" icon="$" accent="#8467e8"/>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="page-heading">
          <h3>Clientes registrados</h3>
          <button type="button" className="btn primary" onClick={() => { setShowCliente(v => !v); setFormError(""); }}>{showCliente ? "Cancelar" : "+ Nuevo cliente"}</button>
        </div>
        {showCliente && <form onSubmit={submitCliente} style={{ marginBottom: 18 }}>
          <div className="form-grid">
            <div className="form-field"><label htmlFor="cliente-rut">RUT *</label><input id="cliente-rut" className="form-control" name="rut" placeholder="12345678-9" maxLength="12" required /></div>
            <div className="form-field"><label htmlFor="cliente-razon">Razón social *</label><input id="cliente-razon" className="form-control" name="razon_social" maxLength="200" required /></div>
            <div className="form-field"><label htmlFor="cliente-giro">Giro *</label><input id="cliente-giro" className="form-control" name="giro" maxLength="150" required /></div>
          </div>
          <button className="btn primary" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar cliente"}</button>
        </form>}
        {loading && <p className="helper">Consultando clientes...</p>}
        {clientes && <div className="table-scroll"><table className="data-table"><thead><tr><th>ID</th><th>RUT</th><th>Razón social</th><th>Giro</th></tr></thead><tbody>
          {clientes.items.map(c => <tr key={c.id}><td>{c.id}</td><td>{c.rut}</td><td>{c.razon_social}</td><td>{c.giro}</td></tr>)}
        </tbody></table></div>}
        {clientes && clientes.items.length === 0 && <p className="helper">No hay clientes registrados todavía.</p>}
        {clientes && clientes.count > clientes.items.length && <p className="helper">Mostrando {clientes.items.length} de {clientes.count} clientes. El servidor paginó la lista.</p>}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="page-heading">
          <h3>Presupuestos</h3>
          <button type="button" className="btn primary" disabled={!clientes?.items.length} onClick={() => { setShowPresupuesto(v => !v); setFormError(""); }}>{showPresupuesto ? "Cancelar" : "+ Nuevo presupuesto"}</button>
        </div>
        {showPresupuesto && <form onSubmit={submitPresupuesto} style={{ marginBottom: 18 }}>
          <div className="form-grid">
            <div className="form-field"><label htmlFor="pres-cliente">Cliente *</label><select id="pres-cliente" className="form-control" name="id_cliente" defaultValue="" required><option value="" disabled>Selecciona un cliente</option>{(clientes?.items || []).map(c => <option key={c.id} value={c.id}>{c.razon_social} ({c.rut})</option>)}</select></div>
            <div className="form-field"><label htmlFor="pres-monto">Monto total (CLP) *</label><input id="pres-monto" className="form-control" name="monto_total" type="number" step="1" min="0" required /></div>
          </div>
          <p className="helper">Los presupuestos nuevos se registran en estado Pendiente.</p>
          <button className="btn primary" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar presupuesto"}</button>
        </form>}
        {loading && <p className="helper">Consultando presupuestos...</p>}
        {presupuestos && <div className="table-scroll"><table className="data-table"><thead><tr><th>ID</th><th>Cliente</th><th>Monto</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          {presupuestos.items.map(p => <tr key={p.id}>
            <td>#{p.id}</td><td>{lookup.get(Number(p.id_cliente)) || `Cliente #${p.id_cliente}`}</td><td>{money(p.monto_total)}</td><td><Tag value={p.estado}/></td>
            <td><button className="btn ghost" type="button" onClick={() => setCotizadorId(prev => prev === p.id ? null : p.id)}>{cotizadorId === p.id ? 'Cerrar cotizador' : 'Cotizador inteligente'}</button>{p.estado === "Pendiente" ? <div className="top-actions"><button className="btn ghost" type="button" disabled={editingId != null || saving} onClick={() => cambiarEstado(p.id, "Aprobado")}>Aprobar</button><button className="btn ghost" type="button" disabled={editingId != null || saving} onClick={() => cambiarEstado(p.id, "Rechazado")}>Rechazar</button></div> : "—"}</td>
          </tr>)}
        </tbody></table></div>}
        {presupuestos && presupuestos.items.length === 0 && <p className="helper">Todavía no hay presupuestos registrados.</p>}
        {presupuestos && presupuestos.count > presupuestos.items.length && <p className="helper">Mostrando {presupuestos.items.length} de {presupuestos.count} presupuestos. Los indicadores de estado consideran únicamente los registros cargados.</p>}
      </div>
      {cotizadorId != null && <div className="card" style={{ marginTop: 16 }}><CotizadorInteligente key={cotizadorId} presupuestoId={cotizadorId} /></div>}
      <FinanzasCobrosReal />
    </div>
  );
}
