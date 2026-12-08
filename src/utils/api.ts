import { handleLocalFallbackApi } from './localFallbackApi';

// Keep live session bearer tokens in memory only; cross-reload persistence uses HttpOnly cookies
let authToken: string | null = null;
let backendConfirmed = false;
let staticPreviewFallback = false;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function apiRequest<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  if (staticPreviewFallback) {
    return handleLocalFallbackApi<T>(url, options);
  }

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'PIZPREDICT');
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    // Only use static preview fallback if backend was never confirmed reachable and fallback is enabled
    if (!backendConfirmed && import.meta.env.VITE_DISABLE_LOCAL_FALLBACK !== 'true') {
      staticPreviewFallback = true;
      return handleLocalFallbackApi<T>(url, options);
    }
    throw new Error('Network connection to the PIZPREDICT AI server failed. Please try again.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');

  // If static hosting (no Node backend) returns HTML shell or 404/405 non-JSON before backend is confirmed
  if (!isJson && !backendConfirmed && (res.ok || res.status === 404 || res.status === 405)) {
    if (import.meta.env.VITE_DISABLE_LOCAL_FALLBACK !== 'true') {
      staticPreviewFallback = true;
      return handleLocalFallbackApi<T>(url, options);
    }
  }

  if (!isJson) {
    throw new Error(`Server returned an unexpected response (${res.status}). Please retry.`);
  }

  const data = await res.json().catch(() => null);
  if (data === null) {
    throw new Error(`Unable to parse server response (${res.status}).`);
  }

  backendConfirmed = true;

  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data as T;
}
