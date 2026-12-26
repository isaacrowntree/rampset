"use client";

/** What a device without an account sees at "/": the landing page, or one of
 * the two ways past it. Kept in the URL, so the browser's Back works, a link
 * can go straight to either, and a reload stays put. */

import { useSyncExternalStore } from "react";

export type Entry =
  | { kind: "landing" }
  | { kind: "sign-in" }
  /** `program`: the one picked on the landing page. */
  | { kind: "join"; program?: string };

const CHANGED = "rampset:entry";

/** `?sign-in`, `?join`, or `?join=<program>`. */
export function entryHref(entry: Entry): string {
  if (entry.kind === "landing") return "/";
  if (entry.kind === "sign-in") return "/?sign-in";
  return entry.program ? `/?join=${encodeURIComponent(entry.program)}` : "/?join";
}

export function parseEntry(search: string, standalone: boolean): Entry {
  const params = new URLSearchParams(search);
  const join = params.get("join");
  if (join !== null) return { kind: "join", program: join || undefined };
  // Whoever installed the app has read the pitch.
  if (params.has("sign-in") || standalone) return { kind: "sign-in" };
  return { kind: "landing" };
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

export function openEntry(entry: Entry): void {
  window.history.pushState(null, "", entryHref(entry));
  window.dispatchEvent(new Event(CHANGED));
  window.scrollTo(0, 0);
}

/** Signed in: the address is the app's again. */
export function clearEntry(): void {
  if (window.location.pathname === "/" && /^\?(join|sign-in)/.test(window.location.search)) {
    window.history.replaceState(null, "", "/");
    window.dispatchEvent(new Event(CHANGED));
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The landing page on the server, so "/" is real HTML to a search engine. */
export function useEntry(): Entry {
  const key = useSyncExternalStore(
    subscribe,
    () => `${isStandalone() ? 1 : 0}${window.location.search}`,
    () => "0",
  );
  return parseEntry(key.slice(1), key[0] === "1");
}

/** Set while this device has an account (UserContext), for the script below. */
export const HAS_ACCOUNT_KEY = "liftlog.hasAccount";

/** "/" is prerendered with both the app's skeleton and the landing page, and
 * globals.css shows one. This picks it before first paint, so a lifter never
 * sees the pitch flash by on the way to their workout. */
export const ENTRY_SCRIPT = `try{var s=localStorage;if(s.getItem('${HAS_ACCOUNT_KEY}')||s.getItem('liftlog.sessionAccount')||navigator.standalone||matchMedia('(display-mode: standalone)').matches||/[?&](join|sign-in)/.test(location.search))document.documentElement.dataset.boot='app'}catch(e){}`;
