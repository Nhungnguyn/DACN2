import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useAuth } from "../../../auth/AuthContext";
import { libraryApi, type IndexJob } from "../../../services/library";

export function useDemoIndex(documentId?: string) {
  const { runAuthenticated } = useAuth();
  const [result, setResult] = useState<{ id: string; revision: number; job?: IndexJob; error?: string }>();
  const [refresh, setRefresh] = useState(0);
  const starting = useRef(new Set<string>());
  const current = result?.id === documentId && result?.revision === refresh ? result : undefined;

  useFocusEffect(useCallback(() => {
    if (!documentId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setResult(undefined);
    async function load(id: string) {
      try {
        const job = await runAuthenticated(token => libraryApi.indexJob(token, id));
        if (!active) return;
        setResult({ id, revision: refresh, job });
        if (job.status === "running" || job.status === "waiting") {
          timer = setTimeout(() => void load(id), 2000);
        }
      } catch (error) {
        if (active) setResult({ id, revision: refresh, error: error instanceof Error ? error.message : "Không tải được trạng thái PDF." });
      }
    }
    void load(documentId);
    return () => { active = false; clearTimeout(timer); };
  }, [documentId, refresh, runAuthenticated]));

  async function start() {
    if (!documentId || starting.current.has(documentId)) return;
    starting.current.add(documentId);
    try {
      await runAuthenticated(token => libraryApi.startIndexJob(token, documentId));
      setRefresh(value => value + 1);
    } catch (error) {
      setResult(previous => previous?.id === documentId ? { ...previous,
        error: error instanceof Error ? error.message : "Không bắt đầu được lập chỉ mục." } : previous);
    } finally {
      starting.current.delete(documentId);
    }
  }

  const job = current?.job;
  return { job, error: current?.error, loading: !!documentId && !current,
    running: job?.status === "running" || job?.status === "waiting",
    start, reload: () => setRefresh(value => value + 1) };
}
