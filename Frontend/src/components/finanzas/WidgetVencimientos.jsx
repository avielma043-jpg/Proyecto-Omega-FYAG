import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HORIZONTE_VENCIMIENTOS } from "../../services/alertasVencimientoApi.js";
import "./widget-vencimientos.css";

const pesos = (valor) =>
  `$${valor.toLocaleString("es-CL", { maximumFractionDigits: 0 })}`;

function TablaAlertas({ grupo, titulo, destino }) {
  const [mostrarTodos, setMostrarTodos] = useState(false);
  useEffect(() => setMostrarTodos(false), [grupo]);
  const elementos = grupo.items;
  const visibles = mostrarTodos ? elementos : elementos.slice(0, 5);

  return (
    <section className="omega-due-group">
      <div className="omega-due-head">
        <h4>{titulo}</h4>
        <Link className="btn ghost sm" to={destino.ruta}>{destino.etiqueta}</Link>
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

export default function WidgetVencimientos({ data, error, loading }) {
  return (
    <section className="card omega-due" aria-label="Alertas financieras">
      <div className="omega-due-heading">
        <div>
          <h3>Vencimientos de pagos y cobros</h3>
          <p className="helper">
            Saldos pendientes vencidos, con vencimiento hoy o en los próximos {HORIZONTE_VENCIMIENTOS} días.
          </p>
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
              destino={{ ruta: "/finance?tab=cobros", etiqueta: "Ir a Cobranzas" }}
            />
            <TablaAlertas
              grupo={data.pagar}
              titulo="Por pagar · Proveedores"
              destino={{ ruta: "/purchases?tab=pagos", etiqueta: "Ir a Pagos" }}
            />
          </div>
          <p className="helper">
            Los importes de esta sección corresponden a las cuentas con alerta.
          </p>
        </>
      )}
    </section>
  );
}
