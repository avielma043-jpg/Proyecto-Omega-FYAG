
import React, {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";

import {
  getArticulos,
  createArticulo,
  updateArticulo,
  createMovimiento,
  getMovimientosCardex
} from "./services/logisticaApi";

import { money } from "./data";
import { datosReversa, interpretarCardex, movimientoReversible, originalesReversados } from "./cardex.js";

function getError(error) {
  const data = error.response?.data;

  if (typeof data === "string") return data;
  if (data?.detail) return String(data.detail);

  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([campo, mensaje]) =>
        `${campo}: ${Array.isArray(mensaje)
          ? mensaje.join(", ")
          : String(mensaje)}`
      )
      .join(" | ");
  }

  return error.message || "Error de conexión.";
}

export default function InventoryReal({ role }) {
  const [articulos, setArticulos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [articuloEdicion, setArticuloEdicion] = useState(null);
  const [errorArticulo, setErrorArticulo] = useState("");
  const [error, setError] = useState("");
  const [savingMovement, setSavingMovement] = useState(false);
  const [success, setSuccess] = useState("");
  const [movimientos, setMovimientos] = useState([]);
  const [loadingCardex, setLoadingCardex] = useState(true);
  const [errorCardex, setErrorCardex] = useState("");
  const [cardexCompleto, setCardexCompleto] = useState(false);
  const [reversa, setReversa] = useState(null);
  const [errorReversa, setErrorReversa] = useState("");
  const [guardandoReversa, setGuardandoReversa] = useState(false);
  const guardandoArticulo = useRef(false);
  const tituloArticulo = useRef(null);
  const movimientoEnCurso = useRef(false);
  const consultaCardex = useRef(0);


  const canCreate = [
    "Administrador General",
    "Administración / Finanzas",
    "Bodega / Logística"
  ].includes(role);
 
  const canRegisterMovement = [
  "Administrador General",
  "Bodega / Logística",
  "Bodega/Logística"
  ].includes(role);
  const puedeReversar = role === "Administrador General";
  const puedeEditarPrecio = ["Administrador General", "Administración / Finanzas"].includes(role);
  const reversados = originalesReversados(movimientos);

  const cargarArticulos = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getArticulos();

      const lista = Array.isArray(data)
        ? data
        : data.results || [];

      setArticulos(lista);
    } catch (err) {
      setError(getError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargarArticulos();
  }, [cargarArticulos]);

  useEffect(() => {
    if (showForm && articuloEdicion) tituloArticulo.current?.focus();
  }, [showForm, articuloEdicion]);


const cargarMovimientos = useCallback(async () => {
  const consulta = ++consultaCardex.current;
  setLoadingCardex(true);
  setErrorCardex("");
  setCardexCompleto(false);

  try {
    const historial = interpretarCardex(await getMovimientosCardex());
    if (consulta !== consultaCardex.current) return null;
    setMovimientos(historial.movimientos);
    setCardexCompleto(historial.completo);
    return historial;
  } catch (error) {
    if (consulta === consultaCardex.current) setErrorCardex(getError(error));
    return null;
  } finally {
    if (consulta === consultaCardex.current) setLoadingCardex(false);
  }
}, []);

useEffect(() => {
  cargarMovimientos();
}, [cargarMovimientos]);

async function guardarArticulo(event) {
  event.preventDefault();
  if (guardandoArticulo.current || !canCreate) return;

  const form = new FormData(event.currentTarget);
  const payload = Object.fromEntries(
    ["codigo_interno", "nombre", "categoria", "unidad_medida", "stock_minimo"]
      .map((campo) => [campo, String(form.get(campo) ?? "").trim()])
  );
  if (Object.values(payload).some((valor) => !valor)) {
    setErrorArticulo("Completa todos los campos obligatorios del artículo.");
    return;
  }
  if ((!articuloEdicion || puedeEditarPrecio) && form.has("precio_lista_vigente")) {
    payload.precio_lista_vigente = Number(form.get("precio_lista_vigente"));
  }
  if (articuloEdicion) {
    for (const campo of ["codigo_barras", "ubicacion"]) {
      payload[campo] = String(form.get(campo) ?? "").trim();
    }
    for (const [campo, valor] of Object.entries(payload)) {
      const anterior = articuloEdicion[campo];
      if (campo === "stock_minimo" ? Number(valor) === Number(anterior) : valor === (anterior ?? "")) {
        delete payload[campo];
      }
    }
    if (!Object.keys(payload).length) {
      setErrorArticulo("No hay cambios para guardar.");
      return;
    }
  }

  guardandoArticulo.current = true;
  setSaving(true);
  setErrorArticulo("");
  setSuccess("");

  try {
    if (articuloEdicion) await updateArticulo(articuloEdicion.id, payload);
    else await createArticulo(payload);

    setShowForm(false);
    setArticuloEdicion(null);
    setSuccess(articuloEdicion ? "Artículo actualizado." : "Artículo registrado correctamente.");
    await cargarArticulos();
  } catch (err) {
    setErrorArticulo(getError(err));
  } finally {
    guardandoArticulo.current = false;
    setSaving(false);
  }
}

async function handleIngreso(event) {
  event.preventDefault();

  if (movimientoEnCurso.current || !canRegisterMovement) return;

  const form = event.currentTarget;
  const values = new FormData(form);

  const articuloId = Number(values.get("id_articulo"));
  const cantidad = Number(values.get("cantidad"));
  const precio = Number(values.get("precio_unitario"));

  if (
    !Number.isInteger(articuloId) ||
    articuloId <= 0 ||
    !Number.isFinite(cantidad) ||
    cantidad <= 0 ||
    !Number.isInteger(precio) ||
    precio < 0
  ) {
    setError("Revisa el artículo, la cantidad y el precio.");
    return;
  }

  const payload = {
    id_articulo: articuloId,
    tipo_movimiento: "Ingreso",
    cantidad: cantidad.toFixed(2),
    precio_unitario: precio,
    client_uuid: crypto.randomUUID()
  };

  movimientoEnCurso.current = true;
  setSavingMovement(true);
  setError("");
  setSuccess("");

  try {
    await createMovimiento(payload);
    await cargarArticulos();
    await cargarMovimientos();

    form.reset();
    setSuccess("Ingreso registrado correctamente en Cardex.");
  } catch (err) {
    setError(getError(err));
  } finally {
    movimientoEnCurso.current = false;
    setSavingMovement(false);
  }
}

async function guardarReversa(event) {
  event.preventDefault();
  if (!puedeReversar || !reversa || !cardexCompleto || movimientoEnCurso.current) return;
  const motivo = String(new FormData(event.currentTarget).get("motivo") || "").trim();
  if (motivo.length < 5) {
    setErrorReversa("Escribe un motivo de al menos cinco caracteres.");
    return;
  }
  const { movimiento, uuid } = reversa;
  if (!window.confirm(`¿Reversar el movimiento #${movimiento.id} por ${movimiento.cantidad} unidades? Se registrará un nuevo movimiento en Cardex.`)) return;

  movimientoEnCurso.current = true;
  setGuardandoReversa(true);
  setErrorReversa("");
  setSuccess("");
  try {
    const historial = await cargarMovimientos();
    if (!historial?.completo) {
      setErrorReversa("No se pudo verificar el historial completo. Actualízalo antes de intentar la reversa.");
      return;
    }
    const actual = historial.movimientos.find((mov) => mov.id === movimiento.id);
    const previa = historial.movimientos.find((mov) => mov.tipo_movimiento === "Reversa" &&
      mov.id_movimiento_original === movimiento.id && mov.client_uuid === uuid);
    if (!previa && !movimientoReversible(actual, originalesReversados(historial.movimientos))) {
      setErrorReversa("El movimiento ya fue reversado o dejó de estar disponible para reversa.");
      return;
    }
    const registrada = previa ?? await createMovimiento(datosReversa(actual, motivo, uuid));
    setReversa(null);
    setSuccess(`Reversa #${registrada.id} registrada para el movimiento #${movimiento.id}.`);
    await Promise.all([cargarArticulos(), cargarMovimientos()]);
  } catch (err) {
    setErrorReversa(getError(err));
  } finally {
    movimientoEnCurso.current = false;
    setGuardandoReversa(false);
  }
}

function abrirArticulo(articulo) {
  setErrorArticulo("");
  setSuccess("");
  setArticuloEdicion(articulo);
  setShowForm(true);
}

  return (
    <div>
      <div className="page-heading">
        <div>
          <h2>Inventario y Cardex</h2>
          <p>
            Catálogo real almacenado en PostgreSQL.
          </p>
        </div>

        <div className="top-actions">
          <button
            className="btn ghost"
            onClick={cargarArticulos}
          >
            Actualizar
          </button>

          {canCreate && (
            <button
              className="btn primary"
              onClick={() => showForm ? setShowForm(false) : abrirArticulo(null)}
              disabled={saving}
            >
              {showForm ? "Cancelar" : "+ Nuevo artículo"}
            </button>
          )}
        </div>
      </div>

      {showForm && canCreate && (
        <div className="card">
          <h3 ref={tituloArticulo} tabIndex={-1}>{articuloEdicion ? `Editar artículo ${articuloEdicion.codigo_interno}` : "Registrar nuevo artículo"}</h3>
          {errorArticulo && <p role="alert" className="error-banner">{errorArticulo}</p>}

          <form key={articuloEdicion?.id ?? "nuevo"} onSubmit={guardarArticulo}>
            <div className="form-grid">

              <div className="form-field">
                <label htmlFor="inventario-codigo">Código interno</label>
                <input
                  id="inventario-codigo"
                  className="form-control"
                  name="codigo_interno"
                  placeholder="ART-TEST-001"
                  maxLength={50}
                  defaultValue={articuloEdicion?.codigo_interno ?? ""}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="inventario-nombre">Nombre</label>
                <input
                  id="inventario-nombre"
                  className="form-control"
                  name="nombre"
                  placeholder="Filtro secador"
                  maxLength={200}
                  defaultValue={articuloEdicion?.nombre ?? ""}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="inventario-categoria">Categoría</label>
                <input
                  id="inventario-categoria"
                  className="form-control"
                  name="categoria"
                  placeholder="Refrigeración"
                  maxLength={100}
                  defaultValue={articuloEdicion?.categoria ?? ""}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="inventario-unidad">Unidad de medida</label>
                <input
                  id="inventario-unidad"
                  className="form-control"
                  name="unidad_medida"
                  placeholder="Unidad"
                  maxLength={20}
                  defaultValue={articuloEdicion?.unidad_medida ?? ""}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="inventario-stock">Stock mínimo</label>
                <input
                  id="inventario-stock"
                  className="form-control"
                  name="stock_minimo"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={articuloEdicion?.stock_minimo ?? "5"}
                  required
                />
              </div>

              {(!articuloEdicion || puedeEditarPrecio) && <div className="form-field">
                <label htmlFor="inventario-precio">Precio de lista (CLP)</label>
                <input
                  id="inventario-precio"
                  className="form-control"
                  name="precio_lista_vigente"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={articuloEdicion?.precio_lista_vigente ?? "15000"}
                  required
                />
              </div>}
              {articuloEdicion && (
                <>
                  <label className="form-field">
                    Código de barras
                    <input className="form-control" name="codigo_barras" maxLength={100} defaultValue={articuloEdicion.codigo_barras ?? ""} />
                  </label>
                  <label className="form-field">
                    Ubicación
                    <input className="form-control" name="ubicacion" maxLength={100} defaultValue={articuloEdicion.ubicacion ?? ""} />
                  </label>
                </>
              )}
            </div>

            {!articuloEdicion && <p className="helper">
              El artículo se creará con stock 0.
              Las existencias se registran en Cardex.
            </p>}

            <button
              className="btn primary"
              type="submit"
              disabled={saving}
            >
              {saving
                ? "Guardando..."
                : articuloEdicion ? "Guardar cambios" : "Guardar en PostgreSQL"}
            </button>
          </form>
        </div>
      )}

{canRegisterMovement && (
  <div className="card">
    <h3>Registrar ingreso de inventario</h3>

    <form onSubmit={handleIngreso}>
      <div className="form-grid">
        <div className="form-field">
          <label>Artículo</label>
          <select
            className="form-control"
            name="id_articulo"
            defaultValue=""
            required
          >
            <option value="" disabled>
              Selecciona un artículo
            </option>

            {articulos.map((articulo) => (
              <option
                key={articulo.id}
                value={articulo.id}
              >
                {articulo.codigo_interno} - {articulo.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label>Cantidad de ingreso</label>
          <input
            className="form-control"
            name="cantidad"
            type="number"
            min="0.01"
            step="0.01"
            defaultValue="10"
            required
          />
        </div>

        <div className="form-field">
          <label>Precio unitario (CLP)</label>
          <input
            className="form-control"
            name="precio_unitario"
            type="number"
            min="0"
            step="1"
            defaultValue="15000"
            required
          />
        </div>
      </div>

      <p className="helper">
        Este movimiento aumentará las existencias
        reales del artículo seleccionado.
      </p>

      <button
        className="btn primary"
        type="submit"
        disabled={savingMovement || guardandoReversa || articulos.length === 0}
      >
        {savingMovement
          ? "Registrando..."
          : "Registrar ingreso"}
      </button>
    </form>
  </div>
)}

<div className="card">
  <h3>Historial de movimientos de Cardex</h3>

  <button
    type="button"
    className="btn ghost"
    onClick={cargarMovimientos}
    disabled={loadingCardex || savingMovement || guardandoReversa}
  >
    Actualizar historial
  </button>

  {loadingCardex && (
    <p>Cargando movimientos...</p>
  )}

  {errorCardex && (
    <p role="alert">Error: {errorCardex}</p>
  )}

  {puedeReversar && !loadingCardex && !errorCardex && !cardexCompleto && (
    <p className="helper">Las reversas requieren verificar el historial completo de Cardex.</p>
  )}
  {puedeReversar && reversa && (
    <form key={reversa.movimiento.id} onSubmit={guardarReversa}>
      <h4>Reversar movimiento #{reversa.movimiento.id}</h4>
      <p>{reversa.movimiento.articulo_nombre || `Artículo ${reversa.movimiento.id_articulo}`} · {reversa.movimiento.cantidad} unidades</p>
      <label className="form-field">
        Motivo de la reversa
        <input className="form-control" name="motivo" minLength={5} disabled={guardandoReversa} required autoFocus />
      </label>
      <div className="top-actions">
        <button type="submit" className="btn primary" disabled={guardandoReversa || savingMovement || loadingCardex || !cardexCompleto}>
          {guardandoReversa ? "Registrando reversa…" : "Confirmar reversa"}
        </button>
        <button type="button" className="btn ghost" disabled={guardandoReversa} onClick={() => {
          setReversa(null);
          setErrorReversa("");
        }}>Cancelar reversa</button>
      </div>
      {errorReversa && <p role="alert">{errorReversa}</p>}
    </form>
  )}

  {!loadingCardex && !errorCardex && (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Artículo</th>
            <th>Movimiento</th>
            <th>Cantidad</th>
            <th>Usuario</th>
            <th>Precio unitario</th>
            {puedeReversar && <th>Acciones</th>}
          </tr>
        </thead>

        <tbody>
          {movimientos.map((mov) => (
            <tr key={mov.id}>
              <td>
                {mov.fecha_movimiento
                  ? new Date(
                      mov.fecha_movimiento
                    ).toLocaleString("es-CL")
                  : "—"}
              </td>

              <td>
                {mov.articulo_nombre ||
                  `Artículo ${mov.id_articulo}`}
              </td>

              <td>{mov.tipo_movimiento}{mov.tipo_movimiento === "Reversa" && ` de #${mov.id_movimiento_original}`}</td>

              <td>{mov.cantidad}</td>

              <td>
                {mov.usuario_username || "—"}
              </td>

              <td>
                {money(mov.precio_unitario)}
              </td>
              {puedeReversar && (
                <td>
                  {reversados.has(mov.id) && "Ya reversado"}
                  {cardexCompleto && movimientoReversible(mov, reversados) && (
                    <button type="button" className="btn ghost tiny" disabled={savingMovement || guardandoReversa || !!reversa} onClick={() => {
                      setErrorReversa("");
                      setReversa({ movimiento: mov, uuid: crypto.randomUUID() });
                    }}>Reversar</button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {movimientos.length === 0 && (
        <p>No existen movimientos registrados.</p>
      )}
    </div>
  )}
</div>

      {error && (
        <div className="test-banner" role="alert">
          Error: {error}
        </div>
      )}

      {success && (
        <div className="card" role="status">
          {success}
        </div>
      )}

      <div className="card">
        <h3>
          Artículos registrados: {articulos.length}
        </h3>

        {loading ? (
          <p>Cargando artículos...</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Artículo</th>
                  <th>Categoría</th>
                  <th>Stock</th>
                  <th>Stock mínimo</th>
                  <th>Precio</th>
                  {canCreate && <th>Acciones</th>}
                </tr>
              </thead>

              <tbody>
                {articulos.map((articulo) => (
                  <tr key={articulo.id}>
                    <td>{articulo.codigo_interno}</td>
                    <td>{articulo.nombre}</td>
                    <td>{articulo.categoria}</td>
                    <td>{articulo.stock_disponible}</td>
                    <td>{articulo.stock_minimo}</td>
                    <td>
                      {money(
                        articulo.precio_lista_vigente
                      )}
                    </td>
                    {canCreate && (
                      <td>
                        <button type="button" className="btn ghost tiny" disabled={saving} onClick={() => abrirArticulo(articulo)}>
                          Editar artículo
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>

            {articulos.length === 0 && !error && (
              <p>No hay artículos registrados.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
