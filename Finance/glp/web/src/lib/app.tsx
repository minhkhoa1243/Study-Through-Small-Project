"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";

/** Bản demo không đăng nhập: trình duyệt nhận một tổ chức (tenant) riêng qua cookie HttpOnly.
 *  Context giữ tổ chức, danh sách kỳ, kỳ đang chọn và bộ đếm làm mới sau mỗi thao tác ghi. */
type Period = { period: string; state: string; blockers: number; open: number; vehicles: number; legs: number };
export type Me = { role: "OWNER" | "ANALYST" | "VIEWER" | "ADMIN"; role_label: string; actor: string; tester: boolean };
type Ctx = {
  org: any | null;
  me: Me | null;
  /** Đổi phiên (đăng nhập tester / thoát): cập nhật tổ chức, vai trò và làm mới mọi dữ liệu. */
  signedIn: (r: { me: Me } & Record<string, any>) => void;
  periods: Period[];
  period: string | null;
  setPeriod: (p: string) => void;
  tick: number;
  refresh: () => void;
  setOrg: (o: any) => void;
  failed: boolean;
};
const C = createContext<Ctx>({ org: null, me: null, signedIn: () => {}, periods: [], period: null, setPeriod: () => {}, tick: 0, refresh: () => {}, setOrg: () => {}, failed: false });

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [org, setOrg] = useState<any>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [period, setPeriodState] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    api("/session", { method: "POST" })
      .then((r: any) => {
        setMe(r.me);
        setOrg(r);
      })
      .catch(() => setFailed(true));
  }, []);
  const signedIn = useCallback((r: { me: Me } & Record<string, any>) => {
    setMe(r.me);
    setOrg(r);
    setTick((t) => t + 1);
  }, []);
  useEffect(() => {
    if (tick > 0) api("/org").then(setOrg).catch(() => {});  // tên tổ chức có thể đổi khi nạp dữ liệu mẫu
  }, [tick]);
  useEffect(() => {
    if (!org) return;
    api<Period[]>("/periods")
      .then((ps) => {
        setPeriods(ps);
        setPeriodState((cur) => {
          let saved: string | null = null;
          try {
            saved = localStorage.getItem("glp-period");
          } catch {}
          const want = cur ?? saved;
          return ps.some((p) => p.period === want) ? want : ps[0]?.period ?? null;
        });
      })
      .catch(() => {});
  }, [org, tick]);
  const setPeriod = useCallback((p: string) => {
    setPeriodState(p);
    try {
      localStorage.setItem("glp-period", p);
    } catch {}
  }, []);
  return <C.Provider value={{ org, me, signedIn, periods, period, setPeriod, tick, refresh, setOrg, failed }}>{children}</C.Provider>;
}

export const useApp = () => useContext(C);
