"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";

/** Chế độ gọn: không đăng nhập. Lần đầu vào trang, máy chủ cấp một phiên khách ẩn danh (cookie HttpOnly);
 *  các lần sau trả lại đúng hồ sơ đang làm của trình duyệt này. */
type Guest = { company: any; assessment_id: number } | null;
type Ctx = { guest: Guest; error: unknown; set: (g: Guest) => void; reload: () => Promise<void> };
const GuestCtx = createContext<Ctx>({ guest: null, error: null, set: () => {}, reload: async () => {} });

export function GuestProvider({ children }: { children: React.ReactNode }) {
  const [guest, set] = useState<Guest>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(async () => {
    try {
      set(await api("/guest", { method: "POST" }));
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return <GuestCtx.Provider value={{ guest, error, set, reload }}>{children}</GuestCtx.Provider>;
}

export const useGuest = () => useContext(GuestCtx);
