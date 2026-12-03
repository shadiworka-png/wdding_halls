"use client";

import * as React from "react";
import { MAX_COMPARE, toggleCompare } from "@/lib/compare/compare";

/**
 * The browser's compare list (C-11): hall slugs and names in localStorage,
 * shared by every compare button and the tray through a window event.
 * Storage can be unavailable (private mode): the list then lives in memory.
 */
export type CompareItem = { slug: string; name: string };

const KEY = "munasaba.compare";
const EVENT = "munasaba:compare";
let memory: CompareItem[] = [];

function read(): CompareItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return memory;
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (x): x is CompareItem => !!x && typeof x.slug === "string" && typeof x.name === "string",
      )
      .slice(0, MAX_COMPARE);
  } catch {
    return memory;
  }
}

function write(list: CompareItem[]) {
  memory = list;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage blocked: keep the in-memory copy.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useCompareList() {
  const [list, setList] = React.useState<CompareItem[]>([]);
  React.useEffect(() => {
    const sync = () => setList(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = React.useCallback((item: CompareItem): boolean => {
    const current = read();
    const r = toggleCompare(
      current.map((c) => c.slug),
      item.slug,
    );
    if (r.full) return false;
    write(r.list.map((slug) => current.find((c) => c.slug === slug) ?? item));
    return true;
  }, []);

  const clear = React.useCallback(() => write([]), []);
  const remove = React.useCallback(
    (slug: string) => write(read().filter((c) => c.slug !== slug)),
    [],
  );
  return { list, toggle, clear, remove };
}
