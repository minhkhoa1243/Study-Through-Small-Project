"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";

/** Tải một tài nguyên JSON; poll(data) trả true thì tải lại sau 1,5 giây (dùng khi đang xử lý nền).
 *  Gọi reload() sau một thao tác (ví dụ bấm Chấm điểm) cũng bật lại vòng tải nếu dữ liệu mới đang xử lý. */
export function useApi<T = any>(path: string | null, poll?: (d: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<any>(null);
  const [loading, setLoading] = useState(!!path);
  const pollRef = useRef(poll);
  pollRef.current = poll;
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true);
  const reloadRef = useRef<() => Promise<T | null>>(async () => null);

  const reload = useCallback(async () => {
    if (!path) return null;
    clearTimeout(timer.current);
    try {
      const d = await api<T>(path);
      setData(d);
      setError(null);
      if (alive.current && pollRef.current?.(d)) timer.current = setTimeout(() => reloadRef.current(), 1500);
      return d;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setLoading(false);
    }
  }, [path]);
  reloadRef.current = reload;

  useEffect(() => {
    alive.current = true;
    setLoading(!!path);
    reload();
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, [reload, path]);

  return { data, error, loading, reload, setData };
}

export const isBusy = (a: any) => !!a && ((a.progress && !a.progress.failed) || a.status === "deep_running");
