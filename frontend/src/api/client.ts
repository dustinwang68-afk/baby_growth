// The backend lives on a different origin in production (GitHub Pages
// serves the frontend; Render serves the API), so every request needs an
// absolute URL there. Set VITE_API_BASE at build time to that origin, e.g.
// https://your-app.onrender.com — no trailing slash. Left empty (the
// default in local dev), requests stay relative and go through Vite's dev
// proxy in vite.config.ts instead.
const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/$/, "");

function resolveUrl(path: string): string {
  return path.startsWith("/") ? `${API_BASE}${path}` : path;
}

// Exported for the one place that needs a raw fetch() instead of the
// json-only `api` helper below (Backup.tsx downloads a file response).
export const apiUrl = resolveUrl;

const TOKEN_KEY = "baby_app_token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData) && options.body) {
    headers["Content-Type"] = "application/json";
  }
  if (token) headers["Authorization"] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(resolveUrl(path), { ...options, headers });
  } catch (e) {
    throw new ApiError(0, "网络连接失败，请检查网络后重试");
  }

  let data: any = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message = data?.message || "请求失败，请稍后重试";
    throw new ApiError(res.status, message, data?.error);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body?: any) =>
    request<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: any) =>
    request<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: <T>(path: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<T>(path, { method: "POST", body: form });
  },
};
