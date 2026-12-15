import { auth } from '../firebase.ts';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : '';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['X-Firebase-Token'] = token;
  }

  const resp = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const text = await resp.text();
  let json: Record<string, unknown> = {};
  const isHtml = /^\s*<(!doctype|html)/i.test(text);
  if (!isHtml) {
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { message: text };
    }
  } else {
    json = {
      error: `HTTP_${resp.status}`,
      message:
        resp.status === 403
          ? `The hosting proxy blocked ${options.method || 'GET'} ${url} (403 Forbidden). Try reloading the browser tab, opening the preview in a full tab, or signing in again.`
          : `Server returned an unexpected response (${resp.status}) for ${url}.`,
    };
  }

  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      String(json.error || 'ERROR'),
      String(json.message || json.error || `Request failed (${resp.status})`)
    );
  }

  return json as T;
}
