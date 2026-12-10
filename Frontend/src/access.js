import { ACCESS, NORMALIZE_ROLE, ROLES } from './data.js';

function normalizarRol(rol) {
  return typeof rol === 'string' && Object.hasOwn(NORMALIZE_ROLE, rol)
    ? NORMALIZE_ROLE[rol]
    : null;
}

export function rolDesdeSesion(sesion) {
  const nombre = sesion?.nombre_rol;
  const claim = sesion?.claims?.nombre_rol;
  const rol = normalizarRol(nombre ?? claim);
  if (sesion?.claims && Object.hasOwn(sesion.claims, 'nombre_rol') && rol !== normalizarRol(claim)) {
    return null;
  }
  return rol;
}

export function puedeAccederModulo(rol, modulo) {
  if (!ROLES.includes(rol)) return false;
  if (modulo === 'tech') return true;
  if (modulo === 'solicitudes') {
    return ['Administrador General', 'Administración / Finanzas', 'Supervisor de Obras'].includes(rol);
  }
  return ACCESS[rol].includes(modulo);
}

export function puedeGestionarPagos(rol) {
  return rol === 'Administrador General' || rol === 'Administración / Finanzas';
}

export function puedeAprobarPresupuestos(rol) {
  return rol === 'Administrador General' || rol === 'Administración / Finanzas';
}

export function rolesAsignables(rol, roles) {
  if (!puedeAccederModulo(rol, 'security')) return [];
  return roles.filter((opcion) => {
    const destino = normalizarRol(opcion?.nombre_rol);
    const id = Number(opcion?.id_rol);
    return Number.isSafeInteger(id) && id > 0 && destino !== null &&
      (rol === 'Administrador General' || destino !== 'Administrador General');
  });
}

export function puedeEditarUsuario(rol, usuario, roles) {
  if (!usuario || !puedeAccederModulo(rol, 'security')) return false;
  if (rol === 'Administrador General') return true;

  const destino = normalizarRol(usuario.nombre_rol);
  const opcion = roles.find((opcionRol) => String(opcionRol?.id_rol) === String(usuario.rol));
  return destino !== null && destino !== 'Administrador General' && destino === normalizarRol(opcion?.nombre_rol);
}
