"use client";

import { useEffect, useRef, useState } from "react";
import type { Limits, Pick } from "@/lib/advice";
import type { FplData } from "@/lib/data";
import type { Answers, Question } from "@/lib/worker";

// Everyone, not just players you can buy: you may own someone who has left.
export const poolOf = (data: FplData): Pick[] =>
  data.players.map((p) => ({
    id: p.id, team: p.team, pos: p.pos, price: p.price, points: p.selectable ? p.forecast : p.forecast.map(() => 0),
  }));
export const limitsOf = (data: FplData): Limits => ({
  clubLimit: data.rules.clubLimit, maxFree: data.rules.maxFreeTransfers,
});

type Reply = { id: number; answer?: unknown; error?: string };

let worker: Worker | null = null;
let loadedFor: FplData | null = null;
let lastId = 0;
const waiting = new Map<number, (reply: Reply) => void>();

function ask(data: FplData, question: Question, reply: (r: Reply) => void): () => void {
  if (!worker) {
    worker = new Worker(new URL("../lib/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: r }: MessageEvent<Reply>) => {
      waiting.get(r.id)?.(r);
      waiting.delete(r.id);
    };
    worker.onerror = () => {
      waiting.forEach((fn, id) => fn({ id, error: "The planner stopped" }));
      waiting.clear();
      worker = null;
      loadedFor = null;
    };
  }
  if (loadedFor !== data) {
    worker.postMessage({ pool: poolOf(data), limits: limitsOf(data) });
    loadedFor = data;
  }
  const id = ++lastId;
  waiting.set(id, reply);
  worker.postMessage({ id, question });
  return () => waiting.delete(id);
}

// Asks the planner a question and re-asks when it changes. The last answer
// stays on screen, marked stale, while a new one is worked out.
export function useAdvice<K extends Question["kind"]>(data: FplData, question: Extract<Question, { kind: K }> | null) {
  const key = question ? JSON.stringify(question) : null;
  const [result, setResult] = useState<{ key: string; answer: Answers[K] | null; failed: boolean } | null>(null);
  const latest = useRef(question);
  useEffect(() => {
    latest.current = question;
  });
  useEffect(() => {
    if (key === null) return;
    return ask(data, latest.current!, (r) =>
      setResult({ key, answer: (r.answer as Answers[K]) ?? null, failed: r.error !== undefined }),
    );
  }, [data, key]);
  const current = result !== null && result.key === key;
  return {
    answer: key === null ? null : (result?.answer ?? null),
    stale: key !== null && !current,
    failed: current && result.failed,
  };
}
