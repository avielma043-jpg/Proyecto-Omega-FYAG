import React, { useEffect, useState } from "react";
import { getAlertasVencimiento } from "../../services/alertasVencimientoApi";
import "./widget-vencimientos.css";

const pesos = (valor) => `$${Number(valor || 0).toLocaleString("es-CL", { maximumFractionDigits: 0 })}`;

function mostrarError(error) {
  if (error?.response?.status === 401) return "La sesión venció. Vuelve a iniciar sesión.";
  if (error?.response?.status === 403) return "No tienes permisos para consultar las alertas financieras.";
  if (error?.response?.status >= 500) return "No se pudo consultar el servidor. Revisa que Django esté encendido.";
  const detail = error?.response?.data?.detail;
  return typeof detail === "string" ? detail : "No fue posible cargar los vencimientos.";
}

function TablaAlertas({ grupo, titulo, destino, go }) {
  const [mostrarTodos, setMostrarTodos] = useState(false);
  useEffect(() => setMostrarTodos(false), [grupo]);
  const elementos = grupo?.items || [];
  const visibles = mostrarTodos ? elementos : elementos.slice(0, 5);
  return (
    <section className="omega-due-group">
      <div className="omega-due-head">
        <h4>{titulo}</h4>
        <button className="btn ghost sm" type="button" onClick={() => go(destino)}>
          Ir a {destino === "purchases" ? "Compras" : "Finanzas"}
        </button>
      </div>
      <div className="omega-due-stats">
        <span><strong>{grupo?.vencidos ?? 0}</strong> vencido(s)</span>
        <span><strong>{grupo?.hoy ?? 0}</strong> vencen hoy</span>
        <span><strong>{grupo?.proximos ?? 0}</strong> próximos</span>
        <span>Saldo: <strong>{pesos(grupo?.saldo_total)}</strong></span>
      </div>
      {visibles.length === 0 ? (
        <p className="helper">No hay documentos con saldo pendiente que venzan en este período.</p>
      ) : (
        <div className="omega-due-scroll">
          <table className="omega-due-table">
            <thead><tr>
              <th>Documento</th><th>Cliente / proveedor</th><th>Vence</th><th>Saldo</th><th>Estado</th>
            </tr></thead>
            <tbody>{visibles.map((item) => (
              <tr key={`${item.tipo}-${item.documento_id}`}>
                <td>#{item.documento_id} · {item.referencia}</td>
                <td>{item.contraparte}</td>
                <td>{item.fecha_vencimiento}</td>
                <td className="omega-due-money">{pesos(item.saldo_pendiente)}</td>
                <td><span className={`omega-due-status omega-due-${item.situacion.toLowerCase()}`}>
                  {item.situacion === "VENCIDO"
                    ? `${Math.abs(item.dias_restantes)} d atrasado`
                    : item.situacion === "HOY" ? "Hoy" : `En ${item.dias_restantes} d`}
                </span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!mostrarTodos && elementos.length > 5 && (
        <button className="btn ghost sm" type="button" onClick={() => setMostrarTodos(true)}>
          Mostrar {elementos.length - 5} documentos más
        </button>
      )}
      {grupo?.truncado && (
        <p className="helper">Se listan los primeros {grupo.mostrando} de {grupo.cantidad} registros. Los totales incluyen todos.</p>
      )}
    </section>
  );
}

export default function WidgetVencimientos({ go = () => {} }) {
  const [dias, setDias] = useState(14);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activo = true;
    setLoading(true);
    setError("");
    getAlertasVencimiento(dias).then((respuesta) => {
      if (activo) setData(respuesta);
    }).catch((err) => {
      if (activo) { setError(mostrarError(err)); setData(null); }
    }).finally(() => { if (activo) setLoading(false); });
    return () => { activo = false; };
  }, [dias, revision]);

  return (
    <section className="card omega-due" aria-label="Alertas financieras">
      <div className="omega-due-heading">
        <div>
          <h3>Vencimientos de pagos y cobros</h3>
          <p className="helper">Documentos registrados, no pagos automáticos. Actualiza para ver los últimos movimientos.</p>
        </div>
        <div className="omega-due-controls">
          <label htmlFor="omega-due-days">Próximos días</label>
          <select id="omega-due-days" className="form-control" value={dias}
            onChange={(e) => setDias(Number(e.target.value))}>
            {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <button className="btn subtle sm" type="button" disabled={loading}
            onClick={() => setRevision((r) => r + 1)}>
            {loading ? "Cargando..." : "Actualizar"}
          </button>
        </div>
      </div>
      {error && <p className="omega-due-error" role="alert">{error}</p>}
      {loading && <p className="helper" role="status">Consultando vencimientos...</p>}
      {!loading && data && <>
        <p className="omega-due-date">Corte: {data.fecha_consulta} · Hasta: {data.hasta}</p>
        <div className="omega-due-columns">
          <TablaAlertas grupo={data.cobrar} titulo="Por cobrar · Clientes" destino="finance" go={go}/>
          <TablaAlertas grupo={data.pagar} titulo="Por pagar · Proveedores" destino="purchases" go={go}/>
        </div>
        {data.compras_sin_vencimiento?.cantidad > 0 && (
          <p className="omega-due-warning">
            {data.compras_sin_vencimiento.cantidad} documento(s) de compra con saldo {pesos(data.compras_sin_vencimiento.saldo_total)}
            {" "}no tienen fecha de vencimiento. Revísalos en Compras.
          </p>
        )}
        <p className="helper">Solo perfiles financieros autorizados. Los importes son saldos de documentos, no utilidad de la empresa.</p>
      </>}
    </section>
  );
}
