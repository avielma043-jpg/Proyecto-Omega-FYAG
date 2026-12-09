import React, { useCallback, useEffect, useState } from "react";
import { Stat, Tag, DataCard } from "./ui";
import { money, nfmt } from "./data";
import { getDashboardKPIs, getAlertasStock } from "./services/dashboardApi";
import { getArticulos } from "./services/logisticaApi";
import { getObras } from "./services/obrasApi";
import WidgetVencimientos from "./components/finanzas/WidgetVencimientos";

const INITIAL = { kpis: null, inventario: null, obras: null, alertas: null };

function listado(data) {
  if (Array.isArray(data)) return { items: data, total: data.length };
  if (data && Array.isArray(data.results)) {
    const total = Number(data.count);
    return { items: data.results, total: Number.isFinite(total) ? total : data.results.length };
  }
  throw new Error("El servidor devolvió un listado inesperado.");
}

function mensajeError(error) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (error?.response?.status === 403) return "Tu usuario no tiene permiso para consultar este recurso.";
  if (error?.response?.status === 401) return "La sesión venció. Inicia sesión nuevamente.";
  return error?.message || "No fue posible consultar el servidor.";
}

function fmtCantidad(value) {
  return Number.isFinite(Number(value)) ? nfmt(Number(value)) : "—";
}

function calcularObrasActivas(agrupadas) {
  if (!agrupadas || typeof agrupadas !== "object") return null;
  return Number(agrupadas["En proceso"] ?? 0);
}

export default function DashboardReal({ role, go, openTech }) {
  const [datos, setDatos] = useState(INITIAL);
  const [errores, setErrores] = useState({});
  const [cargando, setCargando] = useState(true);

  const actualizar = useCallback(async () => {
    setCargando(true);
    const consultas = {
      kpis: getDashboardKPIs,
      inventario: getArticulos,
      obras: getObras,
      alertas: getAlertasStock
    };

    // La falla de una consulta no bloquea las demás secciones.
    const nombres = Object.keys(consultas);
    const resultados = await Promise.allSettled(nombres.map((nombre) => consultas[nombre]()));
    const siguientesDatos = {};
    const siguientesErrores = {};

    resultados.forEach((resultado, indice) => {
      const nombre = nombres[indice];
      if (resultado.status === "rejected") {
        siguientesDatos[nombre] = null;
        siguientesErrores[nombre] = mensajeError(resultado.reason);
        return;
      }
      try {
        siguientesDatos[nombre] = nombre === "kpis"
          ? resultado.value
          : listado(resultado.value);
      } catch (error) {
        siguientesDatos[nombre] = null;
        siguientesErrores[nombre] = mensajeError(error);
      }
    });

    setDatos(siguientesDatos);
    setErrores(siguientesErrores);
    setCargando(false);
  }, []);

  useEffect(() => { actualizar(); }, [actualizar]);

  const kpis = datos.kpis;
  const cantidadObrasActivas = calcularObrasActivas(kpis?.obras_por_estado);
  const alertas = datos.alertas?.items ?? [];
  const ultimasObras = [...(datos.obras?.items ?? [])]
    .sort((a, b) => String(b.fecha_creacion || "").localeCompare(String(a.fecha_creacion || "")))
    .slice(0, 5);
  const totalObras = kpis?.obras_por_estado
    ? Object.values(kpis.obras_por_estado).reduce((suma, valor) => suma + Number(valor || 0), 0)
    : datos.obras?.total;
  const dataDisponible = Object.values(datos).some((valor) => valor !== null);

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">PROYECTO OMEGA / DATOS REALES</div>
          <h2 className="page-title">Panel de control</h2>
          <div className="page-description">Indicadores operativos obtenidos de Django y PostgreSQL.</div>
        </div>
        <div className="page-actions">
          <button className="btn ghost" type="button" onClick={actualizar} disabled={cargando}>
            {cargando ? "Actualizando..." : "Actualizar datos"}
          </button>
        </div>
      </div>

      {cargando && <p role="status" className="helper">Consultando los indicadores del ERP...</p>}

      {!cargando && Object.keys(errores).length > 0 && (
        <div className="card" role="alert" style={{ marginBottom: 16 }}>
          <strong>Algunas consultas no pudieron completarse.</strong>
          <p className="helper" style={{ marginTop: 8 }}>Los indicadores sin información se muestran como «—», no como cero.</p>
          {Object.entries(errores).map(([fuente, texto]) => (
            <p key={fuente} style={{ margin: "4px 0", color: "#b32433" }}>
              {fuente === "kpis" ? "Indicadores" : fuente === "inventario" ? "Inventario" : fuente === "obras" ? "Obras" : "Alertas de stock"}: {texto}
            </p>
          ))}
        </div>
      )}

      <div className="stat-grid">
        <Stat
          title="Artículos en bodega"
          value={datos.inventario ? fmtCantidad(datos.inventario.total) : "—"}
          meta="Catálogo registrado en PostgreSQL"
          icon="▣"
        />
        <Stat
          title="Obras en ejecución"
          value={cantidadObrasActivas === null ? "—" : fmtCantidad(cantidadObrasActivas)}
          meta={totalObras == null ? "Obras registradas" : `${fmtCantidad(totalObras)} obras registradas`}
          icon="♧"
          accent="#12a278"
          tint="#e7f8ee"
        />
        <Stat
          title="Stock crítico"
          value={kpis ? fmtCantidad(kpis.alertas_stock_critico) : "—"}
          meta="Artículos en o bajo su mínimo"
          icon="!"
          accent="#ec9a25"
          tint="#fff2df"
        />
        <Stat
          title="Compras del mes"
          value={kpis && kpis.compras_del_mes != null ? money(kpis.compras_del_mes) : "—"}
          meta="Importe neto de documentos del mes, con IVA"
          icon="$"
          accent="#8467e8"
          tint="#f0eafa"
        />
      </div>

      {(["Administrador General", "Administración / Finanzas", "Administración"].includes(role)) && (
        <WidgetVencimientos go={go} />
      )}

      <div className="grid-2">
        <DataCard title="Obras recientes" sub="Trabajos registrados en el sistema">
          {datos.obras && ultimasObras.length === 0 && <p className="helper">Aún no existen obras registradas.</p>}
          {!datos.obras && <p className="helper">Sin datos disponibles de Obras.</p>}
          {ultimasObras.map((obra) => (
            <div className="list-row" key={obra.id}>
              <span className="row-icon">♧</span>
              <div className="flex-grow">
                <strong>{obra.tipo_servicio || `Obra #${obra.id}`}</strong>
                <small>Obra #{obra.id} · {obra.fecha_creacion || "Sin fecha"}</small>
              </div>
              <Tag value={obra.estado || "Sin estado"} />
            </div>
          ))}
          <button className="btn subtle section-gap" type="button" onClick={() => go("works")}>
            Ver gestión de obras
          </button>
        </DataCard>

        <DataCard title="Alertas de stock" sub="Materiales que requieren atención">
          {datos.alertas && alertas.length === 0 && <p className="helper">Sin artículos bajo el mínimo registrado.</p>}
          {!datos.alertas && <p className="helper">Sin información de alertas de stock.</p>}
          {alertas.slice(0, 5).map((articulo) => (
            <div className="list-row" key={articulo.id}>
              <span className="row-icon">!</span>
              <div className="flex-grow">
                <strong>{articulo.nombre || articulo.codigo_interno || `Artículo #${articulo.id}`}</strong>
                <small>Stock: {fmtCantidad(articulo.stock_disponible)} · mínimo: {fmtCantidad(articulo.stock_minimo)}</small>
              </div>
              <Tag value="Crítico" />
            </div>
          ))}
          {datos.alertas && datos.alertas.total > 5 && (
            <p className="helper">Se muestran las primeras 5 de {fmtCantidad(datos.alertas.total)} alertas.</p>
          )}
          <button className="btn subtle section-gap" type="button" onClick={() => go("inventory")}>
            Abrir inventario
          </button>
        </DataCard>
      </div>

      <div className="grid-2 section-gap">
        <DataCard title="Resumen financiero" sub="Cifras calculadas por el servidor">
          <div className="list-row">
            <div className="flex-grow"><strong>Presupuestos aprobados del mes</strong><small>Obras creadas durante el mes actual</small></div>
            <strong>{kpis && kpis.presupuestos_aprobados_mes != null ? money(kpis.presupuestos_aprobados_mes) : "—"}</strong>
          </div>
          <div className="list-row">
            <div className="flex-grow"><strong>Compras del mes</strong><small>Facturas, boletas y guías menos notas de crédito</small></div>
            <strong>{kpis && kpis.compras_del_mes != null ? money(kpis.compras_del_mes) : "—"}</strong>
          </div>
        </DataCard>
        <DataCard title="Accesos rápidos" sub="Operaciones de la empresa">
          <div className="stacked">
            <button className="btn ghost" type="button" onClick={() => go("inventory")}>Inventario y Cardex</button>
            <button className="btn ghost" type="button" onClick={() => go("purchases")}>Compras y Proveedores</button>
            <button className="btn ghost" type="button" onClick={() => go("works")}>Obras y Técnicos</button>
            <button className="btn ghost" type="button" onClick={openTech}>Portal para técnicos</button>
          </div>
          <p className="helper section-gap">Perfil actual: {role || "Sin rol"}. Esta pantalla solo consulta datos; no modifica registros.</p>
        </DataCard>
      </div>
      {!cargando && !dataDisponible && <p className="helper">Comprueba que Django esté encendido y que tu sesión siga activa.</p>}
    </div>
  );
}
