"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { useI18n } from "./i18n";

type Me = { user: any; company: any | null; unread: number; sessions: number } | null;
type Ctx = { me: Me; loading: boolean; reload: () => Promise<Me>; logout: () => Promise<void> };
const Session = createContext<Ctx>({ me: null, loading: true, reload: async () => null, logout: async () => {} });

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me>(null);
  const [loading, setLoading] = useState(true);
  const { setLang } = useI18n();

  const reload = useCallback(async () => {
    try {
      const data = await api("/me");
      setMe(data);
      return data;
    } catch (e) {
      if (!(e instanceof ApiError) || e.status === 401) setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload().then((d) => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem("lang");
      } catch {}
      if (d?.user?.locale && !saved) setLang(d.user.locale);
    });
  }, [reload, setLang]);

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setMe(null);
    window.location.href = "/login";
  }, []);

  return <Session.Provider value={{ me, loading, reload, logout }}>{children}</Session.Provider>;
}

export const useSession = () => useContext(Session);

export function homeFor(me: Me): string {
  if (!me) return "/login";
  const u = me.user;
  if (!u.role) return "/onboarding";
  if (u.role === "admin") return "/admin";
  if (u.role === "verifier") return "/verifier";
  return me.company ? "/dashboard" : "/onboarding";
}
