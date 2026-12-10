import assert from 'node:assert/strict';
import axios, { AxiosError } from 'axios';
import { getUsers, login } from '../src/api.js';
import { apiClient } from '../src/services/apiClient.js';
import { getAlertasVencimiento, HORIZONTE_VENCIMIENTOS } from '../src/services/alertasVencimientoApi.js';
import { useAuthStore } from '../src/stores/useAuthStore.js';

const estadoInicial = useAuthStore.getState();
const adaptadorApi = apiClient.defaults.adapter;
const adaptadorAxios = axios.defaults.adapter;
const storageOriginal = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  },
});

const usuarios = 'core/usuarios/';
const roles = 'core/roles/';
const indicadores = 'reportes/dashboard-kpis/';
const rutaAlertas = 'obras/alertas-financieras/';
const sesion = { access: 'acceso-inicial', refresh: 'renovacion-inicial', id_usuario: 5 };
const renovada = { access: 'acceso-nuevo', refresh: 'renovacion-nueva' };
const respuesta = (config, data) => ({ config, data, status: 200 });

function rechazo(config, status, data = {}) {
  return new AxiosError('Error simulado', 'ERR_BAD_REQUEST', config, undefined, { config, status, data });
}

function iniciar(datos = sesion) {
  useAuthStore.getState().saveSession(datos);
}

try {
  iniciar();
  const inicioRenovacion = Promise.withResolvers();
  const terminarRenovacion = Promise.withResolvers();
  const recibir401Tardio = Promise.withResolvers();
  const solicitudTardiaEnviada = Promise.withResolvers();
  let renovaciones = 0;
  const peticiones = [];
  axios.defaults.adapter = async (config) => {
    renovaciones++;
    inicioRenovacion.resolve(config);
    return respuesta(config, await terminarRenovacion.promise);
  };
  apiClient.defaults.adapter = async (config) => {
    const authorization = config.headers.get('Authorization');
    peticiones.push([config.url, authorization]);
    if (authorization === 'Bearer acceso-nuevo') return respuesta(config, []);
    if (config.url === indicadores) {
      solicitudTardiaEnviada.resolve();
      await recibir401Tardio.promise;
    }
    throw rechazo(config, 401);
  };

  const tardia = apiClient.get(indicadores);
  const simultaneas = Promise.all([apiClient.get(usuarios), apiClient.get(roles)]);
  const [config] = await Promise.all([inicioRenovacion.promise, solicitudTardiaEnviada.promise]);
  assert.equal(axios.getUri(config), '/api/core/auth/refresh/');
  assert.deepEqual(JSON.parse(config.data), { refresh: sesion.refresh });
  terminarRenovacion.resolve(renovada);
  await simultaneas;
  recibir401Tardio.resolve();
  await tardia;
  assert.equal(renovaciones, 1);
  assert.equal(useAuthStore.getState().session.refresh, renovada.refresh);
  for (const endpoint of [usuarios, roles, indicadores]) {
    assert.deepEqual(peticiones.filter(([url]) => url === endpoint), [
      [endpoint, 'Bearer acceso-inicial'],
      [endpoint, 'Bearer acceso-nuevo'],
    ]);
  }

  iniciar();
  for (const [fallar, codigo] of [
    [(config) => { throw new AxiosError('Red simulada', 'ERR_NETWORK', config); }, 'SESSION_NETWORK'],
    [(config) => { throw new AxiosError('Tiempo agotado simulado', 'ECONNABORTED', config); }, 'SESSION_NETWORK'],
    [(config) => { throw rechazo(config, 503); }, 'SESSION_UNAVAILABLE'],
    [(config) => respuesta(config, {}), 'SESSION_UNAVAILABLE'],
    [(config) => { throw rechazo(config, 403); }, 'SESSION_FORBIDDEN'],
  ]) {
    const anterior = useAuthStore.getState().session;
    let intentos = 0;
    axios.defaults.adapter = async (config) => {
      intentos++;
      return fallar(config);
    };
    await assert.rejects(getUsers(), { code: codigo });
    assert.equal(intentos, 1);
    assert.equal(useAuthStore.getState().session, anterior);
    assert.equal(useAuthStore.getState().sessionNotice, '');
  }
  axios.defaults.adapter = async (config) => respuesta(config, renovada);
  assert.deepEqual(await getUsers(), []);

  iniciar();
  let intentosRenovacion = 0;
  let intentosProtegidos = 0;
  axios.defaults.adapter = async (config) => {
    intentosRenovacion++;
    return respuesta(config, renovada);
  };
  apiClient.defaults.adapter = async (config) => {
    intentosProtegidos++;
    throw rechazo(config, 401);
  };
  await assert.rejects(getUsers(), { code: 'SESSION_UNAUTHORIZED' });
  assert.equal(intentosProtegidos, 2);
  assert.equal(intentosRenovacion, 1);
  assert.equal(useAuthStore.getState().session.access, renovada.access);

  apiClient.defaults.adapter = async (config) => { throw rechazo(config, 403); };
  await assert.rejects(getUsers(), /no tiene permiso/);
  assert.equal(intentosRenovacion, 1);
  assert.equal(useAuthStore.getState().session.access, renovada.access);

  apiClient.defaults.adapter = async (config) => { throw rechazo(config, 401); };
  await assert.rejects(login('usuario-sintetico', 'clave-sintetica'), /usuario o la contraseña/);
  assert.equal(intentosRenovacion, 1);
  assert.equal(useAuthStore.getState().session.access, renovada.access);

  for (const status of [401, 400]) {
    iniciar();
    axios.defaults.adapter = async (config) => { throw rechazo(config, status, { code: 'token_not_valid' }); };
    await assert.rejects(getUsers(), { code: 'SESSION_EXPIRED' });
    assert.equal(useAuthStore.getState().session, null);
    assert.match(useAuthStore.getState().sessionNotice, /sesión ha vencido/);
  }
  iniciar({ access: sesion.access });
  await assert.rejects(getUsers(), { code: 'SESSION_EXPIRED' });
  assert.equal(useAuthStore.getState().session, null);
  await assert.rejects(getUsers(), { code: 'SESSION_REQUIRED' });

  iniciar();
  const renovacionAnterior = Promise.withResolvers();
  const completarAnterior = Promise.withResolvers();
  axios.defaults.adapter = async (config) => {
    renovacionAnterior.resolve();
    return respuesta(config, await completarAnterior.promise);
  };
  const pendiente = getUsers();
  await renovacionAnterior.promise;
  iniciar({ ...sesion, access: 'otra-cuenta', refresh: 'otra-renovacion', id_usuario: 6 });
  completarAnterior.resolve(renovada);
  await assert.rejects(pendiente, { code: 'SESSION_CHANGED' });
  assert.equal(useAuthStore.getState().session.access, 'otra-cuenta');
  assert.equal(useAuthStore.getState().sessionNotice, '');

  const alertas = {
    fecha_corte: '2026-12-10',
    resumen_global: { total_cuentas_por_cobrar_pendientes: 100000 },
    cuentas_por_cobrar_alerta: [
      { cuenta_id: 12, obra_id: 73, cliente_razon_social: 'Cliente de prueba', saldo_pendiente: 12000,
        fecha_vencimiento: '2026-12-08', dias_para_vencer: -2 },
      { cuenta_id: 13, obra_id: 74, cliente_razon_social: 'Otro cliente', saldo_pendiente: 3000,
        fecha_vencimiento: '2026-12-10', dias_para_vencer: 0 },
    ],
    cuentas_por_pagar_alerta: [
      { documento_id: 22, tipo_documento: 'Factura', folio: 'F-15', proveedor_razon_social: 'Proveedor de prueba',
        saldo_pendiente: 4500, fecha_vencimiento: '2026-12-17', dias_para_vencer: 7 },
    ],
  };
  const servirAlertas = (data) => {
    apiClient.defaults.adapter = async (config) => {
      assert.equal(apiClient.getUri(config), `/api/${rutaAlertas}`);
      return respuesta(config, data);
    };
  };
  servirAlertas(alertas);
  const { fecha_corte, cobrar, pagar } = await getAlertasVencimiento();
  assert.equal(fecha_corte, alertas.fecha_corte);
  assert.equal(cobrar.vencidos, 1);
  assert.equal(cobrar.hoy, 1);
  assert.equal(cobrar.saldo_total, 15000);
  assert.equal(cobrar.items[0].contraparte, 'Cliente de prueba');
  assert.equal(cobrar.items[0].referencia, 'Obra #73');
  assert.equal(pagar.items[0].contraparte, 'Proveedor de prueba');
  assert.equal(pagar.items[0].referencia, 'Factura F-15');
  assert.equal(pagar.items[0].dias_restantes, HORIZONTE_VENCIMIENTOS);
  assert.equal(pagar.items[0].situacion, 'PROXIMO');

  servirAlertas({ ...alertas, cuentas_por_cobrar_alerta: [], cuentas_por_pagar_alerta: [] });
  const sinVencimientos = await getAlertasVencimiento();
  assert.deepEqual(sinVencimientos.cobrar.items, []);
  assert.deepEqual(sinVencimientos.pagar.items, []);

  for (const invalida of [
    null,
    { fecha_corte: alertas.fecha_corte, cuentas_por_cobrar_alerta: [] },
    { ...alertas, cuentas_por_pagar_alerta: [{ ...alertas.cuentas_por_pagar_alerta[0], saldo_pendiente: null }] },
    { ...alertas, cuentas_por_pagar_alerta: [{ ...alertas.cuentas_por_pagar_alerta[0], dias_para_vencer: 8 }] },
  ]) {
    servirAlertas(invalida);
    await assert.rejects(getAlertasVencimiento(), /datos incompletos/);
  }
  apiClient.defaults.adapter = async (config) => { throw rechazo(config, 503); };
  await assert.rejects(getAlertasVencimiento(), (error) => error.response?.status === 503);
  console.log('OK: renovación JWT y alertas financieras con respuestas sintéticas');
} finally {
  apiClient.defaults.adapter = adaptadorApi;
  axios.defaults.adapter = adaptadorAxios;
  useAuthStore.setState({ session: estadoInicial.session, sessionNotice: estadoInicial.sessionNotice });
  if (storageOriginal) Object.defineProperty(globalThis, 'localStorage', storageOriginal);
  else delete globalThis.localStorage;
}
