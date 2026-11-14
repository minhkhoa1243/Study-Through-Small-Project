/* eslint-disable @typescript-eslint/no-explicit-any */
export const API = "/api/v1";

export class ApiError extends Error {
  constructor(public status: number, public body: any) {
    super(body?.message ?? `HTTP ${status}`);
  }
}

type Opts = { method?: string; json?: unknown; form?: FormData };

export async function raw(path: string, opts: Opts = {}): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    method: opts.method ?? (opts.json !== undefined || opts.form ? "POST" : "GET"),
    credentials: "same-origin",
    headers: opts.json !== undefined ? { "content-type": "application/json" } : undefined,
    body: opts.json !== undefined ? JSON.stringify(opts.json) : opts.form,
  });
  if (!res.ok) {
    let body: any = null;
    try {
      body = await res.json();
    } catch {}
    throw new ApiError(res.status, body);
  }
  return res;
}

export async function api<T = any>(path: string, opts: Opts = {}): Promise<T> {
  return (await raw(path, opts)).json();
}

/** Tải tệp về máy; trả SHA-256 máy chủ ghi ở header (nếu có). */
export async function download(path: string, fallbackName: string): Promise<string | null> {
  const res = await raw(path);
  const blob = await res.blob();
  const cd = res.headers.get("content-disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return res.headers.get("x-content-sha256");
}

export function errorText(e: any): string {
  if (e instanceof ApiError) {
    if (e.body?.message) return e.body.message;
    if (e.status >= 500) return "Máy chủ gặp lỗi. Hãy thử lại sau.";
  }
  if (e instanceof TypeError) return "Mất kết nối mạng. Hãy thử lại.";
  return "Không thực hiện được.";
}
