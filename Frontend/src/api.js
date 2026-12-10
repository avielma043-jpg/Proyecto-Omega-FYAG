import { apiClient, SessionError } from "./services/apiClient.js";

export const errorMessage = (data, status) => {
  if (Array.isArray(data?.errores) && data.errores.length > 0) {
    return data.errores.join(" · ");
  }
  if (data?.detail) return String(data.detail);
  if (data && typeof data === "object") {
    return Object.entries(data)
      .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
      .join(" · ")
      .slice(0, 450);
  }
  return `Error HTTP ${status}`;
};

export function normalizeAxiosError(error) {
  if (error instanceof SessionError) {
    return error;
  }
  if (error?.response?.status === 403) {
    return new Error("Tu perfil no tiene permiso para realizar esta operación.");
  }
  if (error?.response) {
    return new Error(errorMessage(error.response.data, error.response.status));
  }
  return new Error("No se pudo conectar con el servidor. Revisa tu conexión y vuelve a intentarlo.");
}

async function requestWithAxios(method, endpoint, payload) {
  try {
    const response = await apiClient.request({
      method,
      url: endpoint,
      ...(payload !== undefined ? { data: payload } : {}),
    });
    return response.data;
  } catch (error) {
    throw normalizeAxiosError(error);
  }
}

export const login = async (username, password) => {
  try {
    const response = await apiClient.post("core/auth/login/", {
      username,
      password,
    });
    return response.data;
  } catch (error) {
    if (error.response?.status === 401) {
      throw new Error("El usuario o la contraseña son incorrectos, o la cuenta está inactiva.");
    }
    if (error.response?.status === 403) {
      throw new Error("El servidor denegó el inicio de sesión.");
    }
    if (error.response) {
      throw new Error(errorMessage(error.response.data, error.response.status));
    }
    throw normalizeAxiosError(error);
  }
};

export const getUsers = () =>
  requestWithAxios("GET", "core/usuarios/");

export const getRoles = () =>
  requestWithAxios("GET", "core/roles/");

export const createUser = (payload) =>
  requestWithAxios("POST", "core/usuarios/", payload);

export const editUser = (id, payload) =>
  requestWithAxios("PATCH", `core/usuarios/${encodeURIComponent(id)}/`, payload);

export const listResult = (data) =>
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : [];