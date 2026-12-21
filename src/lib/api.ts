const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 800;

// C13: Keep short-lived access JWT strictly in memory (never in localStorage)
let inMemoryAccessToken: string | null = null;
let inflightRefresh: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
  // Clean up any legacy token previously stored in localStorage
  try {
    localStorage.removeItem('puma_token');
  } catch {
    // Ignore storage errors
  }
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function clearClientSessionStorage(): void {
  inMemoryAccessToken = null;
  try {
    localStorage.removeItem('puma_token');
    localStorage.removeItem('puma-task-storage');
  } catch {
    // Ignore storage errors
  }
}

/**
 * C7: Silently obtains a fresh 15m access JWT using the HttpOnly; SameSite=Strict refresh cookie.
 */
export async function refreshAccessToken(): Promise<{
  token: string;
  user: unknown;
  permissions?: Record<string, boolean>;
  scope?: string;
  authMode?: 'local' | 'ldap';
} | null> {
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include'
        });
        if (!res.ok) {
          inMemoryAccessToken = null;
          return null;
        }
        const data = (await res.json()) as { token?: string };
        inMemoryAccessToken = data.token || null;
        return JSON.stringify(data);
      } catch {
        return null;
      } finally {
        inflightRefresh = null;
      }
    })();
  }

  const raw = await inflightRefresh;
  if (!raw) return null;
  return JSON.parse(raw);
}

async function retryFetch(input: RequestInfo, init: RequestInit, retries = MAX_RETRIES): Promise<Response> {
  try {
    return await fetch(input, { ...init, credentials: 'include' });
  } catch (err) {
    if (retries > 0) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      return retryFetch(input, init, retries - 1);
    }
    throw err;
  }
}

async function extractErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string; message?: string };
    if (body?.error) return body.error;
    if (body?.message) return body.message;
  } catch {
    // Non-JSON response
  }
  return `${fallback}: ${res.status} ${res.statusText}`;
}

function redirectToLoginOnAuthFailure() {
  clearClientSessionStorage();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

async function authorizedFetch(endpoint: string, init: RequestInit): Promise<Response> {
  const makeHeaders = (): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {})
  });

  let res = await retryFetch(`/api${endpoint}`, { ...init, headers: makeHeaders() });

  if (res.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.token) {
      res = await retryFetch(`/api${endpoint}`, { ...init, headers: makeHeaders() });
    }
  }

  if (res.status === 401) {
    redirectToLoginOnAuthFailure();
  }

  return res;
}

export const api = {
  async get<T>(endpoint: string): Promise<T> {
    const res = await authorizedFetch(endpoint, { method: 'GET' });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'API GET Error'));
    return res.json();
  },

  async post<T>(endpoint: string, data: unknown): Promise<T> {
    const res = await authorizedFetch(endpoint, {
      method: 'POST',
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'API POST Error'));
    if (res.status === 204) return undefined as T;
    return res.json();
  },

  async put<T>(endpoint: string, data: unknown): Promise<T> {
    const res = await authorizedFetch(endpoint, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'API PUT Error'));
    if (res.status === 204) return undefined as T;
    return res.json();
  },

  async patch<T>(endpoint: string, data: unknown): Promise<T> {
    const res = await authorizedFetch(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'API PATCH Error'));
    if (res.status === 204) return undefined as T;
    return res.json();
  },

  async delete<T = void>(endpoint: string): Promise<T> {
    const res = await authorizedFetch(endpoint, { method: 'DELETE' });
    if (!res.ok) throw new Error(await extractErrorMessage(res, 'API DELETE Error'));
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
};
