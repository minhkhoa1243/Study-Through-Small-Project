/* eslint-disable @typescript-eslint/no-explicit-any */
import { fmtLang } from "./fmt";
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

/** Thông báo lỗi của máy chủ viết bằng tiếng Việt; khi giao diện là tiếng Anh thì dịch các mã lỗi thường gặp, còn lại giữ nguyên. */
const EN: Record<string, string> = {
  no_session: "Your session has expired. Reload the page to start again.",
  forbidden_role: "Your current role is not allowed to do this.",
  bad_code: "Wrong admin code.",
  too_many_attempts: "Too many wrong attempts. Try again in 15 minutes.",
  admin_disabled: "The server has no admin code configured (TESTER_ADMIN_CODE_SHA256).",
  maker_checker: "The creator cannot approve their own factor. Sign in as admin in another session to approve.",
  factor_invalid: "This factor cannot be approved: check unit and boundary (WTW only).",
  blockers_open: "Critical exceptions are still open in Data quality.",
  test_factors: "Cannot publish: the run uses TEST / ILLUSTRATIVE factors. An approved real factor is required.",
  dqi_low_reason: "DQI is below 60: the owner must add a reason before publishing.",
  no_data: "This period has no trip and fuel/electricity data yet.",
  vehicle_in_use: "These vehicles already have trips, fuel or GPS data; revert those imports first.",
  invalid_transition: "This action is not allowed in the current status.",
  validation_error: "Some fields are invalid. Please check them.",
  not_found: "Not found.",
  reason_required: "Please give a reason (at least 5 characters).",
  bad_file_type: "Only .csv or .xlsx files are accepted.",
  file_too_large: "The file is too large.",
  already_resolved: "This exception has already been resolved.",
};

export function errorText(e: any): string {
  const en = fmtLang() === "en";
  if (e instanceof ApiError) {
    if (en && e.body?.code && EN[e.body.code]) return EN[e.body.code];
    if (e.body?.message) return e.body.message;
    if (e.status >= 500) return en ? "Server error. Please try again later." : "Máy chủ gặp lỗi. Hãy thử lại sau.";
  }
  if (e instanceof TypeError) return en ? "Network error. Please try again." : "Mất kết nối mạng. Hãy thử lại.";
  return en ? "The action failed." : "Không thực hiện được.";
}
