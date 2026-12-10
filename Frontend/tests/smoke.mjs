import assert from 'node:assert/strict';
import { ACCESS, ROLES, NORMALIZE_ROLE, money, seed, nextId, costWork } from '../src/data.js';
import { login, getRoles, getUsers, createUser, editUser, listResult } from '../src/api.js';
import { apiClient } from '../src/services/apiClient.js';
import { useAuthStore } from '../src/stores/useAuthStore.js';

const demo = seed();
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
};

apiClient.defaults.adapter = async (config) => {
  const method = config.method.toUpperCase();
  captures.push({
    method,
    url: apiClient.getUri(config),
    authorization: config.headers.get('Authorization'),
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

  console.log('OK: datos sinteticos, contratos HTTP y JWT fuera de las URLs');
} finally {
  apiClient.defaults.adapter = originalAdapter;
  useAuthStore.setState({ session: originalSession });
}
