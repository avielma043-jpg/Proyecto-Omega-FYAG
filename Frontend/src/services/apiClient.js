import axios from "axios";
import { useAuthStore } from "../stores/useAuthStore.js";

const authEndpoint = /(?:^|\/)core\/auth\/(?:login|refresh)\/?(?:[?#]|$)/;
const expiredMessage = "La sesión ha vencido. Inicia sesión nuevamente.";
const changedMessage = "La sesión cambió antes de completar la solicitud. Vuelve a intentarlo.";
// Una renovación conserva la identidad de la sesión, un nuevo inicio de sesión la reemplaza.
const sessionIds = new WeakMap();
let pendingRefresh = null;

export class SessionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SessionError";
    this.code = code;
  }
}

function sessionId(session) {
  if (!session) return null;
  if (!sessionIds.has(session)) sessionIds.set(session, Symbol());
  return sessionIds.get(session);
}

function expiredSession() {
  useAuthStore.getState().clearSession(expiredMessage);
  return new SessionError("SESSION_EXPIRED", expiredMessage);
}

async function refreshSession(session) {
  let data;
  try {
    ({ data } = await axios.post(
      "/api/core/auth/refresh/",
      { refresh: session.refresh },
      { timeout: 15000 }
    ));
  } catch (error) {
    if (useAuthStore.getState().session !== session) {
      throw new SessionError("SESSION_CHANGED", changedMessage);
    }
    const status = error?.response?.status;
    if (status === 401 || (status === 400 && error.response.data?.code === "token_not_valid")) {
      throw expiredSession();
    }
    if (status === 403) {
      throw new SessionError("SESSION_FORBIDDEN", "El servidor denegó la renovación de tu sesión.");
    }
    if (!error?.response) {
      throw new SessionError("SESSION_NETWORK", "No se pudo conectar para renovar tu sesión. Revisa tu conexión y vuelve a intentarlo.");
    }
    throw new SessionError("SESSION_UNAVAILABLE", "No se pudo renovar tu sesión en este momento. Vuelve a intentarlo.");
  }

  const store = useAuthStore.getState();
  if (store.session !== session) throw new SessionError("SESSION_CHANGED", changedMessage);
  if (typeof data?.access !== "string" || !data.access.trim() ||
      (data.refresh != null && (typeof data.refresh !== "string" || !data.refresh.trim()))) {
    throw new SessionError("SESSION_UNAVAILABLE", "El servidor devolvió una respuesta incompleta al renovar tu sesión. Vuelve a intentarlo.");
  }

  store.saveSession({ ...session, access: data.access, refresh: data.refresh ?? session.refresh });
  sessionIds.set(useAuthStore.getState().session, sessionId(session));
}

function renewOnce(session) {
  if (pendingRefresh?.session === session) return pendingRefresh.promise;
  const request = {
    session,
    promise: refreshSession(session).finally(() => {
      if (pendingRefresh === request) pendingRefresh = null;
    }),
  };
  pendingRefresh = request;
  return request.promise;
}

export const apiClient = axios.create({
  baseURL: "/api/",
  timeout: 15000,
  headers: { Accept: "application/json" },
});

apiClient.interceptors.request.use((config) => {
  if (authEndpoint.test(config.url ?? "")) return config;

  const session = useAuthStore.getState().session;
  const id = sessionId(session);
  if (config._retry && config._sessionId !== id) {
    throw new SessionError("SESSION_CHANGED", changedMessage);
  }
  config._sessionId = id;
  if (session?.access) config.headers.set("Authorization", `Bearer ${session.access}`);
  return config;
});

apiClient.interceptors.response.use(undefined, async (error) => {
  const original = error.config;
  const status = error.response?.status;
  if (status === 403) {
    error.message = "Tu perfil no tiene permiso para realizar esta operación.";
  }
  if (status !== 401 || !original || authEndpoint.test(original.url ?? "")) throw error;

  const session = useAuthStore.getState().session;
  if (original._sessionId !== sessionId(session)) {
    throw new SessionError("SESSION_CHANGED", changedMessage);
  }
  if (!session) throw new SessionError("SESSION_REQUIRED", "Inicia sesión para continuar.");
  if (original._retry) {
    throw new SessionError("SESSION_UNAUTHORIZED", "No se pudo validar tu sesión para esta operación. Vuelve a intentarlo.");
  }

  // Una respuesta tardía puede llegar cuando otra petición ya renovó el token.
  if (original.headers.get("Authorization") === `Bearer ${session.access}`) {
    if (!session.refresh) throw expiredSession();
    await renewOnce(session);
  }
  original._retry = true;
  return apiClient(original);
});
