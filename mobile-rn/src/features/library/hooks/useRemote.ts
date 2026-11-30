import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

export function useRemote<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const reload = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setError(null);
    try { const value = await loader(); if (current === generation.current) setData(value); }
    catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : "Không thể tải dữ liệu."); }
    finally { if (current === generation.current) setLoading(false); }
  }, [loader]);
  useFocusEffect(useCallback(() => { void reload(); return () => { generation.current++; }; }, [reload]));
  return { data, loading, error, reload };
}

export function useRemoteList<T extends { id: string }>(loader: (offset: number) => Promise<T[]>, pageSize = 100) {
  const items = useRef<T[]>([]);
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const generation = useRef(0);
  const load = useCallback(async (append: boolean) => {
    const current = ++generation.current;
    setLoading(true); setError(null);
    try {
      const page = await loader(append ? items.current.length : 0);
      if (current !== generation.current) return;
      items.current = append ? [...new Map([...items.current, ...page].map(item => [item.id, item])).values()] : page;
      setData(items.current); setHasMore(page.length === pageSize);
    } catch (e) { if (current === generation.current) setError(e instanceof Error ? e.message : "Không thể tải dữ liệu."); }
    finally { if (current === generation.current) setLoading(false); }
  }, [loader, pageSize]);
  const reload = useCallback(() => load(false), [load]);
  const loadMore = useCallback(() => load(true), [load]);
  useFocusEffect(useCallback(() => { void reload(); return () => { generation.current++; }; }, [reload]));
  return { data, loading, error, hasMore, reload, loadMore };
}
