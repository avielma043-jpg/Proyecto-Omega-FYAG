import assert from 'node:assert/strict';
import { ACCESS, ROLES, NORMALIZE_ROLE, money, seed, nextId, costWork } from '../src/data.js';
import { login, getRoles, getUsers, createUser, editUser, listResult, normalizeAxiosError } from '../src/api.js';
import { apiClient } from '../src/services/apiClient.js';
import { useAuthStore } from '../src/stores/useAuthStore.js';
import { puedeAccederModulo, puedeAprobarPresupuestos, puedeEditarUsuario, puedeGestionarPagos, rolDesdeSesion, rolesAsignables } from '../src/access.js';
import { mensajePago, validarCuentaPago } from '../src/services/contratoPagos.js';
import { impedimentoAprobacion, obraVinculada, presupuestoConAprobacion } from '../src/presupuestos.js';
import { datosReversa, interpretarCardex, movimientoReversible, originalesReversados } from '../src/cardex.js';
import { consultarCobrosDashboard, contarPresupuestosPendientes, estadosDashboard, montoDashboard, permisosDashboard, sumarPagosRegistrados } from '../src/dashboard.js';
import { createContacto, deleteContacto, getContactos, updateContacto } from '../src/services/contactosApi.js';

const demo = seed();
assert.deepEqual(ROLES.filter((role) => permisosDashboard(role).finanzas), ['Administrador General', 'Administración / Finanzas']);
assert.deepEqual(ROLES.filter((role) => permisosDashboard(role).presupuestos), ['Administrador General', 'Administración / Finanzas', 'Supervisor de Obras']);
assert.equal(permisosDashboard('Técnico en Terreno').habilitado, false);
assert.equal(permisosDashboard(null).habilitado, false);
assert.equal(montoDashboard(null), null);
assert.equal(sumarPagosRegistrados([], 'total_pagado'), null);
assert.equal(sumarPagosRegistrados([{ total_pagado: 0 }], 'total_pagado'), 0);
assert.throws(() => sumarPagosRegistrados([{}], 'total_pagado'), /datos incompletos/);
assert.equal(contarPresupuestosPendientes([{ estado: 'Pendiente' }, { estado: 'Aprobado' }]), 1);
assert.throws(() => contarPresupuestosPendientes({ results: [], count: 1, next: '/segunda', previous: null }), /datos incompletos/);
assert.equal(estadosDashboard({ Finalizada: 2 })['En proceso'], 0);
const signalDashboard = new AbortController().signal;
assert.equal(await consultarCobrosDashboard([{ id: 1 }, { id: 2 }], async (id) => {
  if (id === 2) throw { response: { status: 404 } };
  return { total_abonado: 25 };
}, signalDashboard), 25);
await assert.rejects(consultarCobrosDashboard([{ id: 1 }], async () => {
  throw new Error('Consulta fallida');
}, signalDashboard), /Consulta fallida/);
assert.equal(demo.items.length, 8);
assert.equal(demo.works.length, 3);
assert.equal(demo.movements.length, 3);
assert.equal(demo.items.reduce((s,i)=>s+i.stock,0), 595);
assert.equal(money(8379),'$ 8.379');
assert.equal(nextId('OB-',demo.works),'OB-0033');
assert.equal(costWork(demo.works[0]),0);
assert.equal(ROLES.length,6);
assert.equal(NORMALIZE_ROLE.Técnico,'Técnico en Terreno');
assert.equal(ACCESS.Consulta.includes('inventory'),false);
assert.equal(10000 * 0.9 * 0.95 * 0.98,8379); // JS exact in this instance

const catalogoRoles = Object.keys(NORMALIZE_ROLE).map((nombre_rol, index) => ({
  id_rol: index + 1,
  nombre_rol,
}));
const adminGeneral = rolDesdeSesion({ nombre_rol: 'Administrador General' });
const administracion = rolDesdeSesion({ claims: { nombre_rol: 'Administración' } });
const tecnico = rolDesdeSesion({ nombre_rol: 'Técnico' });
assert.deepEqual(catalogoRoles.map(rolDesdeSesion), ROLES);
for (const sesion of [null, {}, { nombre_rol: '' }, { nombre_rol: 'Administrador TI' },
  { nombre_rol: '__proto__' }, { nombre_rol: 'constructor' }, { nombre_rol: 1 },
  { nombre_rol: 'Administrador General', claims: { nombre_rol: null } },
  { nombre_rol: 'Administrador General', claims: { nombre_rol: 'Consulta' } }]) {
  const rol = rolDesdeSesion(sesion);
  assert.equal(rol, null);
  for (const modulo of ['dashboard', 'security', 'solicitudes', 'tech']) {
    assert.equal(puedeAccederModulo(rol, modulo), false);
  }
}
assert.equal(puedeAccederModulo(adminGeneral, 'security'), true);
assert.equal(puedeAccederModulo(administracion, 'security'), true);
assert.equal(puedeAccederModulo(tecnico, 'security'), false);
assert.equal(puedeAccederModulo(tecnico, 'tech'), true);
assert.equal(puedeAccederModulo('Consulta', 'reports'), true);
assert.equal(puedeAccederModulo('Consulta', 'solicitudes'), false);
assert.equal(puedeAccederModulo('Supervisor de Obras', 'solicitudes'), true);

const catalogoConDesconocido = [...catalogoRoles, { id_rol: 7, nombre_rol: 'Administrador TI' }];
assert.deepEqual(rolesAsignables(adminGeneral, catalogoConDesconocido), catalogoRoles);
assert.deepEqual(rolesAsignables(administracion, catalogoConDesconocido), catalogoRoles.slice(1));
assert.deepEqual(rolesAsignables(tecnico, catalogoRoles), []);
const cuentaAdmin = { rol: 1, nombre_rol: 'Administrador General' };
const cuentaTecnica = { rol: 5, nombre_rol: 'Técnico' };
assert.equal(puedeEditarUsuario(adminGeneral, cuentaAdmin, catalogoRoles), true);
assert.equal(puedeEditarUsuario(administracion, cuentaAdmin, catalogoRoles), false);
assert.equal(puedeEditarUsuario(administracion, cuentaTecnica, catalogoRoles), true);
assert.equal(puedeEditarUsuario(administracion, { ...cuentaTecnica, rol: 1 }, catalogoRoles), false);
assert.equal(puedeEditarUsuario(administracion, { rol: 5 }, catalogoRoles), false);
assert.equal(puedeEditarUsuario(tecnico, cuentaTecnica, catalogoRoles), false);
assert.match(normalizeAxiosError({ response: { status: 403 } }).message, /no tiene permiso/);

assert.deepEqual(ROLES.filter(puedeGestionarPagos), [adminGeneral, administracion]);
const cuentaPagada = { obra_id: 21, saldo_pendiente: 0, pagos: [] };
assert.equal(validarCuentaPago(cuentaPagada, '21', 'obra_id', ['saldo_pendiente']), cuentaPagada);
assert.throws(() => validarCuentaPago(cuentaPagada, 22, 'obra_id', ['saldo_pendiente']), /otra cuenta/);
assert.throws(
  () => validarCuentaPago({ ...cuentaPagada, saldo_pendiente: null }, 21, 'obra_id', ['saldo_pendiente']),
  /incompletos/
);
assert.throws(
  () => validarCuentaPago({ ...cuentaPagada, pagos: [{ id: 1 }] }, 21, 'obra_id', ['saldo_pendiente']),
  /incompletos/
);
assert.match(mensajePago({ isAxiosError: true }, true), /Revisa el saldo y el historial/);

assert.deepEqual(ROLES.filter(puedeAprobarPresupuestos), [adminGeneral, administracion]);
const presupuestoPendiente = { id: 87, estado: 'Pendiente', precio_venta_neto: 1200, detalles: [{ id: 1 }] };
assert.equal(impedimentoAprobacion(presupuestoPendiente), '');
assert.match(impedimentoAprobacion({ ...presupuestoPendiente, detalles: [] }), /partida/);
assert.match(impedimentoAprobacion({ ...presupuestoPendiente, precio_venta_neto: 0 }), /mayor que cero/);
const presupuestoAprobado = presupuestoConAprobacion(presupuestoPendiente, {
  estado_presupuesto: 'Aprobado', monto_a_cobrar_bruto: 1428,
});
assert.equal(presupuestoAprobado.estado, 'Aprobado');
assert.equal(presupuestoAprobado.monto_total, 1428);
assert.match(impedimentoAprobacion(presupuestoAprobado), /pendiente/);
assert.equal(obraVinculada([{ id_presupuesto: null }, { id_presupuesto: '87' }], 87), true);
assert.equal(obraVinculada([{ id_presupuesto: null }, { id_presupuesto: 88 }], 87), false);

const ingreso = { id: 11, tipo_movimiento: 'Ingreso', id_articulo: 6, id_obra: 9, cantidad: '2.50', precio_unitario: 1500 };
const reversa = { id: 12, tipo_movimiento: 'Reversa', id_movimiento_original: 11 };
assert.equal(interpretarCardex([ingreso]).completo, true);
assert.equal(interpretarCardex({ results: [ingreso], next: '/pagina-2', previous: null, count: 2 }).completo, false);
assert.equal(interpretarCardex({ results: [ingreso], next: null, previous: null, count: 1 }).completo, true);
assert.throws(() => interpretarCardex({}), /historial/);
assert.equal(movimientoReversible(ingreso, originalesReversados([])), true);
assert.equal(movimientoReversible(ingreso, originalesReversados([reversa])), false);
assert.equal(movimientoReversible({ ...ingreso, tipo_movimiento: 'Cambio' }, new Set()), false);
assert.equal(movimientoReversible({ ...ingreso, tipo_movimiento: 'Reversa' }, new Set()), false);
const uuid = '1e11f923-59c6-4f8b-9798-b1dc4172da32';
assert.deepEqual(datosReversa(ingreso, '  Ingreso duplicado  ', uuid), {
  tipo_movimiento: 'Reversa', id_movimiento_original: 11, id_articulo: 6, id_obra: 9,
  cantidad: '2.50', precio_unitario: 1500, motivo_reversa: 'Ingreso duplicado', client_uuid: uuid,
});

const originalAdapter = apiClient.defaults.adapter;
const originalSession = useAuthStore.getState().session;
const captures = [];
const adminRole = 'Administrador General';
const session = {
  access: 'synthetic-access-token',
  refresh: 'synthetic-refresh-token',
  rut: 'synthetic-rut',
  nombre_rol: adminRole,
  id_usuario: 5,
};

const responses = {
  'core/auth/login/': session,
  'core/usuarios/': [{ id_usuario: 5, username: 'usuario-prueba', nombre_rol: adminRole }],
  'core/roles/': [{ id_rol: 1, nombre_rol: adminRole }],
  'core/usuarios/5/': { id_usuario: 5, estado_activo: true },
  'obras/contactos-cliente/': [{ id: 21, id_cliente: 4 }],
  'compras/contactos/': { results: [{ id: 22, id_proveedor: 8 }] },
};

apiClient.defaults.adapter = async (config) => {
  const method = config.method.toUpperCase();
  captures.push({
    method,
    url: apiClient.getUri(config),
    authorization: config.headers.get('Authorization'),
    payload: config.data ? JSON.parse(config.data) : undefined,
  });

  const status = method === 'POST' && config.url === 'core/usuarios/' ? 201 : 200;
  return { config, status, data: responses[config.url] };
};

try {
  useAuthStore.setState({ session: null });
  const authResponse = await login('usuario-prueba', 'contrasena-sintetica');
  assert.equal(authResponse.nombre_rol, adminRole);
  useAuthStore.setState({ session: authResponse });

  assert.equal(listResult(await getUsers()).length, 1);
  // Reproduce la llamada antigua para comprobar que sus argumentos se ignoran.
  assert.equal(listResult(await getUsers(authResponse)).length, 1);
  assert.equal(listResult(await getRoles()).length, 1);
  await createUser({ username: 'demo', rol: 1, password: 'contrasena-sintetica' });
  await editUser(5, { estado_activo: true });

  assert.deepEqual(captures.map(({ method, url }) => [method, url]), [
    ['POST', '/api/core/auth/login/'],
    ['GET', '/api/core/usuarios/'],
    ['GET', '/api/core/usuarios/'],
    ['GET', '/api/core/roles/'],
    ['POST', '/api/core/usuarios/'],
    ['PATCH', '/api/core/usuarios/5/'],
  ]);
  for (const { authorization } of captures.slice(1)) {
    assert.equal(authorization, 'Bearer synthetic-access-token');
  }

  const inicioContactos = captures.length;
  const camposContacto = { nombre: 'Contacto sintético' };
  assert.deepEqual(await getContactos('cliente', 4), responses['obras/contactos-cliente/']);
  assert.deepEqual(await getContactos('proveedor', 8), responses['compras/contactos/'].results);
  await createContacto('cliente', 4, camposContacto);
  await createContacto('proveedor', 8, camposContacto);
  await updateContacto('cliente', 21, camposContacto);
  await deleteContacto('proveedor', 22);
  assert.deepEqual(captures.slice(inicioContactos).map(({ method, url, payload }) => [method, url, payload]), [
    ['GET', '/api/obras/contactos-cliente/?id_cliente=4', undefined],
    ['GET', '/api/compras/contactos/?id_proveedor=8', undefined],
    ['POST', '/api/obras/contactos-cliente/', { ...camposContacto, id_cliente: 4 }],
    ['POST', '/api/compras/contactos/', { ...camposContacto, id_proveedor: 8 }],
    ['PATCH', '/api/obras/contactos-cliente/21/', camposContacto],
    ['DELETE', '/api/compras/contactos/22/', undefined],
  ]);

  console.log('OK: permisos, roles y contratos HTTP con datos sintéticos');
} finally {
  apiClient.defaults.adapter = originalAdapter;
  useAuthStore.setState({ session: originalSession });
}

await import('./session-alerts.mjs');
