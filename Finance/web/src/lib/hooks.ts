"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Tải một tài nguyên JSON; poll(data) trả true thì tải lại sau 1,5 giây (dùng khi đang xử lý nền). */
export function useApi<T = any>(path: string | null, poll?: (d: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<any>(null);
  const [loading, setLoading] = useState(!!path);
  const pollRef = useRef(poll);
  pollRef.current = poll;

  const reload = useCallback(async () => {
    if (!path) return null;
    try {
      const d = await api<T>(path);
      setData(d);
      setError(null);
      return d;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const d = await reload();
      if (alive && d && pollRef.current?.(d)) timer = setTimeout(tick, 1500);
    };
    setLoading(!!path);
    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [reload, path]);

  return { data, error, loading, reload, setData };
}

export const isBusy = (a: any) => !!a && ((a.progress && !a.progress.failed) || a.status === "deep_running");
