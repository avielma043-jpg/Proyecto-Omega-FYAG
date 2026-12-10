import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DataCard, Tag } from "./ui";
import { money, nfmt } from "./data";
import { puedeAccederModulo } from "./access.js";
import {
  consultarCobrosDashboard, contarPresupuestosPendientes, estadosDashboard,
  listaDashboard, montoDashboard, permisosDashboard, sumarPagosRegistrados,
} from "./dashboard.js";
import { getDashboardKPIs, getAlertasStock } from "./services/dashboardApi";
import { getObras, getPresupuestosParaObras } from "./services/obrasApi";
import { getDocumentos } from "./services/comprasApi";
import { getRentabilidadObras } from "./services/reportesApi";
import { getCuentaYPagosObra } from "./services/finanzasCobrosApi.js";
import { getAlertasVencimiento } from "./services/alertasVencimientoApi.js";
import WidgetVencimientos from "./components/finanzas/WidgetVencimientos";
import "./dashboard.css";

const cargando = { loading: true };
const destinos = {
  cobrar: { ruta: "/finance?tab=cobros", texto: "Ver cobranzas" },
  pagar: { ruta: "/purchases?tab=pagos", texto: "Ver pagos" },
  presupuestos: { ruta: "/finance?tab=presupuestos", texto: "Ver presupuestos" },
  obras: { ruta: "/works", texto: "Ir a Obras" },
  inventario: { ruta: "/inventory", texto: "Ir a Inventario" },
};

function mensajeError(error) {
  if (error?.response?.status === 403) return "Tu perfil no tiene permiso para consultar estos datos.";
  if (error?.response?.status >= 500) return "El servidor no pudo completar la consulta.";
  if (error?.isAxiosError && !error.response) return "No se pudo conectar con el servidor.";
  return error?.message || "No fue posible consultar los datos.";
}

function useDashboard(role, revision) {
  const [respuesta, setRespuesta] = useState(null);

  useEffect(() => {
    const permisos = permisosDashboard(role);
    if (!permisos.habilitado) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    const obras = getObras();
    const consultas = {
      obras: obras.then((data) => listaDashboard(data)),
      kpis: getDashboardKPIs().then((data) => {
        if (!estadosDashboard(data?.obras_por_estado)) throw new Error("El servidor devolvió indicadores incompletos.");
        return data;
      }),
      stock: getAlertasStock().then((data) => listaDashboard(data)),
    };
    if (permisos.presupuestos) consultas.pendientes = getPresupuestosParaObras().then(contarPresupuestosPendientes);
    if (permisos.finanzas) {
      consultas.vencimientos = getAlertasVencimiento();
      consultas.rentabilidad = getRentabilidadObras().then((data) => listaDashboard(data));
      consultas.egresos = getDocumentos().then((data) => sumarPagosRegistrados(listaDashboard(data, true), "total_pagado"));
      consultas.ingresos = obras.then((data) => consultarCobrosDashboard(data, getCuentaYPagosObra, signal));
    }

    setRespuesta({ role, revision, secciones: {} });
    for (const [clave, consulta] of Object.entries(consultas)) {
      const mostrar = (resultado) => {
        if (!signal.aborted) {
          setRespuesta((actual) => ({
            role, revision, secciones: { ...actual.secciones, [clave]: resultado },
          }));
        }
      };
      consulta.then((data) => mostrar({ data }), (error) => mostrar({ error: mensajeError(error) }));
    }
    return () => controller.abort();
  }, [role, revision]);

  return respuesta?.role === role && respuesta.revision === revision ? respuesta.secciones : {};
}

function Acceso({ destino }) {
  return destino && <Link className="omega-dash-link" to={destino.ruta}>{destino.texto} <span aria-hidden="true">→</span></Link>;
}

function Indicador({ titulo, consulta, valor, detalle, destino, formato = nfmt, vacio = "No disponible" }) {
  const disponible = montoDashboard(valor) !== null;
  return (
    <article className="omega-dash-indicador">
      <h4>{titulo}</h4>
      {consulta.loading ? <p className="omega-dash-estado" role="status">Consultando…</p>
        : consulta.error ? <p className="omega-dash-error" role="alert">{consulta.error}</p>
        : disponible ? <strong className="omega-dash-valor">{formato(valor)}</strong>
        : <p className="omega-dash-estado">{vacio}</p>}
      <p className="omega-dash-nota">{detalle}</p>
      <Acceso destino={destino} />
    </article>
  );
}

function EstadoListado({ consulta, vacio }) {
  if (consulta.loading) return <p className="helper" role="status">Consultando…</p>;
  if (consulta.error) return <p className="omega-dash-error" role="alert">{consulta.error}</p>;
  if (!consulta.data?.length) return <p className="helper">{vacio}</p>;
  return null;
}

function GraficoObras({ estados }) {
  const valores = Object.entries(estados);
  const maximo = Math.max(...valores.map(([, cantidad]) => cantidad));
  if (!maximo) return <p className="helper">Todavía no hay obras registradas.</p>;
  return (
    <ul className="omega-dash-grafico" aria-label="Cantidad de obras por estado">
      {valores.map(([estado, cantidad]) => (
        <li key={estado}>
          <span>{estado === "En proceso" ? "En ejecución" : estado === "Finalizada" ? "Finalizadas" : estado === "Suspendida" ? "Suspendidas" : "Canceladas"}</span>
          <span className="omega-dash-barra" aria-hidden="true">
            <span style={{ width: (cantidad * 100 / maximo) + "%" }} />
          </span>
          <strong>{nfmt(cantidad)}</strong>
        </li>
      ))}
    </ul>
  );
}

function Rentabilidad({ consulta }) {
  return (
    <DataCard title="Rentabilidad por obra" sub="Margen del reporte de Django. Considera el presupuesto bruto, los materiales y la mano de obra.">
      <EstadoListado consulta={consulta} vacio="Todavía no hay obras para consultar su rentabilidad." />
      {!!consulta.data?.length && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Obras recientes</th><th>Presupuesto bruto</th><th>Margen del reporte</th></tr></thead>
            <tbody>
              {consulta.data.slice(0, 5).map((obra) => (
                <tr key={obra.id}>
                  <td><strong>{obra.tipo_servicio}</strong><br /><small>Obra #{obra.id} · {obra.estado}</small></td>
                  <td>{montoDashboard(obra.monto_presupuesto) === null ? "No disponible" : money(obra.monto_presupuesto)}</td>
                  <td className={obra.margen_neto < 0 ? "omega-dash-negativo" : ""}>
                    {montoDashboard(obra.margen_neto) === null ? "No disponible" : money(obra.margen_neto)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="omega-dash-pie">
        <small className="helper">El reporte excluye gastos directos. El detalle de Obras incluye esos gastos.</small>
        <Acceso destino={destinos.obras} />
      </div>
    </DataCard>
  );
}

export default function DashboardReal({ role }) {
  const [revision, setRevision] = useState(0);
  const [mostrarStock, setMostrarStock] = useState(false);
  const [mostrarObras, setMostrarObras] = useState(false);
  const permisos = permisosDashboard(role);
  const secciones = useDashboard(role, revision);
  const { obras = cargando, kpis = cargando, stock = cargando, pendientes = cargando,
    vencimientos = cargando, ingresos = cargando, egresos = cargando, rentabilidad = cargando } = secciones;
  const estados = estadosDashboard(kpis.data?.obras_por_estado);
  const saldos = vencimientos.data?.resumen_global;
  const consultas = [obras, kpis, stock, ...(permisos.presupuestos ? [pendientes] : []),
    ...(permisos.finanzas ? [vencimientos, ingresos, egresos, rentabilidad] : [])];
  const actualizando = consultas.some((consulta) => consulta.loading);
  const accesoObras = puedeAccederModulo(role, "works") ? destinos.obras : null;
  const accesoStock = puedeAccederModulo(role, "inventory") ? destinos.inventario : null;

  if (!permisos.habilitado) return null;

  return (
    <div className="omega-dash">
      <header className="omega-dash-cabecera">
        <h2>Resumen de FYAG</h2>
        <button type="button" className="btn ghost" onClick={() => setRevision((r) => r + 1)} disabled={actualizando}>
          {actualizando ? "Actualizando…" : "Actualizar resumen"}
        </button>
      </header>

      {permisos.finanzas && (
        <section aria-labelledby="dashboard-finanzas">
          <h3 id="dashboard-finanzas">Saldos pendientes y dinero registrado</h3>
          <div className="omega-dash-indicadores omega-dash-finanzas">
            <Indicador titulo="Por cobrar" consulta={vencimientos} valor={saldos?.total_cuentas_por_cobrar_pendientes} formato={money}
              detalle="Saldo total pendiente de clientes" destino={destinos.cobrar} />
            <Indicador titulo="Por pagar" consulta={vencimientos} valor={saldos?.total_cuentas_por_pagar_pendientes} formato={money}
              detalle="Saldo total pendiente a proveedores" destino={destinos.pagar} />
            <Indicador titulo="Cobros recibidos" consulta={ingresos} valor={ingresos.data} formato={money}
              detalle="Pagos vigentes de clientes por obras · acumulado" vacio="Todavía no hay cuentas de obra" destino={destinos.cobrar} />
            <Indicador titulo="Pagos efectuados" consulta={egresos} valor={egresos.data} formato={money}
              detalle="Pagos vigentes a proveedores · acumulado" vacio="Todavía no hay documentos de compra" destino={destinos.pagar} />
          </div>
        </section>
      )}

      <section aria-labelledby="dashboard-operacion">
        <h3 id="dashboard-operacion">Operación</h3>
        <div className="omega-dash-indicadores">
          <Indicador titulo="Obras en ejecución" consulta={kpis} valor={estados?.["En proceso"]} detalle="Obras con estado En proceso" destino={accesoObras} />
          <Indicador titulo="Obras finalizadas" consulta={kpis} valor={estados?.Finalizada} detalle="Obras terminadas registradas" destino={accesoObras} />
          {permisos.presupuestos && (
            <Indicador titulo="Presupuestos pendientes" consulta={pendientes} valor={pendientes.data} detalle="Pendientes de decisión"
              destino={permisos.finanzas ? destinos.presupuestos : null} />
          )}
          <Indicador titulo="Stock crítico" consulta={kpis} valor={kpis.data?.alertas_stock_critico} detalle="Artículos en o bajo el mínimo" destino={accesoStock} />
        </div>
      </section>

      {permisos.finanzas && <WidgetVencimientos data={vencimientos.data} error={vencimientos.error} loading={vencimientos.loading} />}

      <div className="omega-dash-columnas">
        <DataCard title="Obras por estado">
          {estados ? <GraficoObras estados={estados} /> : <EstadoListado consulta={kpis} vacio="No hay datos de estados." />}
        </DataCard>
        <DataCard title="Materiales con stock crítico">
          <EstadoListado consulta={stock} vacio="No hay alertas de stock." />
          {stock.data?.slice(0, mostrarStock ? undefined : 5).map((articulo) => (
            <div className="list-row" key={articulo.id}>
              <div className="flex-grow">
                <strong>{articulo.nombre}</strong>
                <small>Disponible {nfmt(Number(articulo.stock_disponible))} · Mínimo {nfmt(Number(articulo.stock_minimo))}</small>
              </div>
              <Tag value="Crítico" />
            </div>
          ))}
          <div className="omega-dash-pie">
            {stock.data?.length > 5 && <button type="button" className="btn ghost sm" aria-expanded={mostrarStock} onClick={() => setMostrarStock((valor) => !valor)}>
              {mostrarStock ? "Ver menos alertas" : "Ver más alertas"}
            </button>}
            <Acceso destino={accesoStock} />
          </div>
        </DataCard>
      </div>

      {permisos.finanzas && (
        <>
          <Rentabilidad consulta={rentabilidad} />
          <section aria-labelledby="dashboard-documentos">
            <h3 id="dashboard-documentos">Presupuestos y compras del mes</h3>
            <div className="omega-dash-indicadores">
              <Indicador titulo="Presupuestado en obras nuevas" consulta={kpis} valor={kpis.data?.presupuestos_aprobados_mes} formato={money}
                detalle="Valor bruto aprobado asociado a obras creadas este mes" destino={destinos.presupuestos} />
              <Indicador titulo="Compras registradas" consulta={kpis} valor={kpis.data?.compras_del_mes} formato={money}
                detalle="Documentos de compra del mes, descontando notas de crédito" destino={{ ruta: "/purchases", texto: "Ver compras" }} />
            </div>
          </section>
        </>
      )}

      <DataCard title="Obras recientes">
        <EstadoListado consulta={obras} vacio="Todavía no hay obras registradas." />
        {obras.data?.slice(0, mostrarObras ? undefined : 5).map((obra) => (
          <div className="list-row" key={obra.id}>
            <div className="flex-grow">
              <strong>{obra.tipo_servicio || "Obra #" + obra.id}</strong>
              <small>Obra #{obra.id} · {obra.fecha_creacion || "Fecha no disponible"}</small>
            </div>
            <Tag value={obra.estado || "Sin estado"} />
          </div>
        ))}
        <div className="omega-dash-pie">
          {obras.data?.length > 5 && <button type="button" className="btn ghost sm" aria-expanded={mostrarObras} onClick={() => setMostrarObras((valor) => !valor)}>
            {mostrarObras ? "Ver menos obras" : "Ver más obras"}
          </button>}
          <Acceso destino={accesoObras} />
        </div>
      </DataCard>
    </div>
  );
}
