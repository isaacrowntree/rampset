"use client";

import { useEffect } from "react";
import { authConfig } from "@/lib/auth";
import { useUser } from "@/state/UserContext";

/** Renders nothing. At an address Rampset has moved from, takes the lifter to
 * the new one on launch and whenever they come back to the app. */
export function MoveHome() {
  const { user, ready, session } = useUser();

  useEffect(() => {
    if (!ready || (user && session === "unknown")) return;
    let busy = false;
    const go = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const { movedTo } = await authConfig();
        if (!movedTo) return;
        const { readyToMove } = await import("@/lib/moveHome");
        if (await readyToMove(user, session === "signed-in")) {
          // Someone with an account here is coming to sign in, not to be sold it.
          window.location.replace(user ? `${movedTo}/?sign-in` : movedTo);
        }
      } catch {
        // Offline: the old app still works; the next launch tries again.
      } finally {
        busy = false;
      }
    };
    void go();
    document.addEventListener("visibilitychange", go);
    return () => document.removeEventListener("visibilitychange", go);
  }, [ready, user, session]);

  return null;
}
