import React, { useEffect, useState } from "react";
import { SessionError } from "../../services/apiClient.js";
import { getAlertasVencimiento, HORIZONTE_VENCIMIENTOS } from "../../services/alertasVencimientoApi.js";
import "./widget-vencimientos.css";

const pesos = (valor) =>
  `$${valor.toLocaleString("es-CL", { maximumFractionDigits: 0 })}`;

function mostrarError(error) {
  if (error instanceof SessionError) return error.message;
  if (error?.response?.status === 403) return "No tienes permisos para consultar las alertas financieras.";
  if (error?.response?.status >= 500) {
    return "El servidor no pudo cargar los vencimientos. Vuelve a intentarlo.";
  }
  if (error?.isAxiosError && !error.response) {
    return "No se pudo conectar para consultar los vencimientos. Revisa tu conexión y vuelve a intentarlo.";
  }
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  return (!error?.isAxiosError && error?.message) || "No fue posible cargar los vencimientos.";
}

function TablaAlertas({ grupo, titulo, destino, go }) {
  const [mostrarTodos, setMostrarTodos] = useState(false);
  useEffect(() => setMostrarTodos(false), [grupo]);
  const elementos = grupo.items;
  const visibles = mostrarTodos ? elementos : elementos.slice(0, 5);

  return (
    <section className="omega-due-group">
      <div className="omega-due-head">
        <h4>{titulo}</h4>
        <button className="btn ghost sm" type="button" onClick={() => go(destino)}>
          Ir a {destino === "purchases" ? "Compras" : "Finanzas"}
        </button>
      </div>
      {elementos.length > 0 && (
        <div className="omega-due-stats">
          <span><strong>{grupo.vencidos}</strong> vencido(s)</span>
          <span><strong>{grupo.hoy}</strong> vencen hoy</span>
          <span><strong>{grupo.proximos}</strong> próximos</span>
          <span>Saldo de estas alertas: <strong>{pesos(grupo.saldo_total)}</strong></span>
        </div>
      )}
      {visibles.length === 0 ? (
        <p className="helper">No hay saldos pendientes vencidos ni por vencer en los próximos {HORIZONTE_VENCIMIENTOS} días.</p>
      ) : (
        <div className="omega-due-scroll">
          <table className="omega-due-table">
            <thead>
              <tr>
                <th>Referencia</th>
                <th>Cliente / proveedor</th>
                <th>Vence</th>
                <th>Saldo</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((item) => (
                <tr key={item.id}>
                  <td>{item.referencia}</td>
                  <td>{item.contraparte}</td>
                  <td>{item.fecha_vencimiento}</td>
                  <td className="omega-due-money">{pesos(item.saldo_pendiente)}</td>
                  <td>
                    <span className={`omega-due-status omega-due-${item.situacion.toLowerCase()}`}>
                      {item.situacion === "VENCIDO"
                        ? `${Math.abs(item.dias_restantes)} d atrasado`
                        : item.situacion === "HOY"
                          ? "Hoy"
                          : `En ${item.dias_restantes} d`}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!mostrarTodos && elementos.length > 5 && (
        <button className="btn ghost sm" type="button" onClick={() => setMostrarTodos(true)}>
          Mostrar {elementos.length - 5} documentos más
        </button>
      )}
    </section>
  );
}

export default function WidgetVencimientos({ go = () => {} }) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activo = true;
    setLoading(true);
    setError("");
    getAlertasVencimiento()
      .then((respuesta) => {
        if (activo) setData(respuesta);
      })
      .catch((err) => {
        if (activo) {
          setError(mostrarError(err));
          setData(null);
        }
      })
      .finally(() => {
        if (activo) setLoading(false);
      });
    return () => {
      activo = false;
    };
  }, [revision]);

  return (
    <section className="card omega-due" aria-label="Alertas financieras">
      <div className="omega-due-heading">
        <div>
          <h3>Vencimientos de pagos y cobros</h3>
          <p className="helper">
            Saldos pendientes vencidos, con vencimiento hoy o en los próximos {HORIZONTE_VENCIMIENTOS} días.
          </p>
        </div>
        <div className="omega-due-controls">
          <button
            className="btn subtle sm"
            type="button"
            disabled={loading}
            onClick={() => setRevision((r) => r + 1)}
          >
            {loading ? "Cargando..." : "Actualizar"}
          </button>
        </div>
      </div>
      {error && (
        <p className="omega-due-error" role="alert">
          {error}
        </p>
      )}
      {loading && (
        <p className="helper" role="status">
          Consultando vencimientos...
        </p>
      )}
      {!loading && data && (
        <>
          <p className="omega-due-date">Corte: {data.fecha_corte}</p>
          <div className="omega-due-columns">
            <TablaAlertas
              grupo={data.cobrar}
              titulo="Por cobrar · Clientes"
              destino="finance"
              go={go}
            />
            <TablaAlertas
              grupo={data.pagar}
              titulo="Por pagar · Proveedores"
              destino="purchases"
              go={go}
            />
          </div>
          <p className="helper">
            Solo perfiles financieros autorizados. Los importes son saldos de documentos, no utilidad de la empresa.
          </p>
        </>
      )}
    </section>
  );
}
