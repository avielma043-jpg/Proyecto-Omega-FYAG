import { useCallback, useEffect, useRef, useState } from 'react';

export function useCuentaPago(id, consultar) {
  const [resultado, setResultado] = useState(null);
  const [revision, setRevision] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const vigente = useRef(null);
  const operacionActiva = useRef(false);

  const cargar = useCallback(async () => {
    if (id == null) return;
    const solicitud = { id, revision, estado: 'cargando' };
    vigente.current = solicitud;
    setResultado(solicitud);

    let respuesta;
    try {
      respuesta = { ...solicitud, estado: 'lista', cuenta: await consultar(id) };
    } catch (error) {
      respuesta = { ...solicitud, estado: error?.response?.status === 404 ? 'ausente' : 'error', error };
    }
    if (vigente.current === solicitud) {
      vigente.current = respuesta;
      setResultado(respuesta);
    }
  }, [id, consultar, revision]);

  useEffect(() => {
    cargar();
    return () => { vigente.current = null; };
  }, [cargar]);

  function permitirCambio() {
    if (operacionActiva.current) return false;
    vigente.current = null;
    setRevision((valor) => valor + 1);
    return true;
  }

  function actualizar() {
    if (!operacionActiva.current) return cargar();
  }

  async function ejecutar(cuenta, accion, { confirmar, recargarListado } = {}) {
    const anterior = vigente.current;
    if (!cuenta || operacionActiva.current || anterior?.id !== id || anterior.cuenta !== cuenta) return;
    if (confirmar && !confirmar()) return;

    operacionActiva.current = true;
    setGuardando(true);
    try {
      let operacion;
      try {
        await accion();
        operacion = { aplicada: true };
      } catch (error) {
        operacion = { aplicada: false, error };
      }
      if (vigente.current !== anterior) return;

      // Incluso una respuesta fallida puede haber llegado después de registrar el pago.
      await Promise.allSettled([cargar(), recargarListado?.()]);
      return operacion;
    } finally {
      operacionActiva.current = false;
      setGuardando(false);
    }
  }

  const vista = id != null && resultado?.id === id && resultado.revision === revision
    ? resultado
    : { estado: id == null ? 'inactiva' : 'cargando' };
  return { ...vista, guardando, permitirCambio, actualizar, ejecutar };
}
