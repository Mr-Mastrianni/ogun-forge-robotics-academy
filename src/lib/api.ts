/** Calls to the membership API with the signed-in member's session token. */
export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export type TokenGetter = () => Promise<string | null>;

export async function api<T = unknown>(
  path: string,
  getToken: TokenGetter,
  { method = 'GET', body, query }: { method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string> } = {},
): Promise<T> {
  const token = await getToken();
  const qs = query ? `?${new URLSearchParams(query)}` : '';
  let res: Response;
  try {
    res = await fetch(`/api/${path}${qs}`, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach Kamitron. Check your connection and try again.');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok || !data?.ok) throw new ApiError(res.status, data?.error || 'Something went wrong. Please try again.', data?.fields);
  return data as T;
}
