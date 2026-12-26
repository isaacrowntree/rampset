"use client";

import { type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { UserProvider, useUser } from "@/state/UserContext";
import { isStandalone, openEntry, useEntry } from "@/lib/entry";
import { Onboarding } from "./account/Onboarding";
import { Landing } from "./landing/Landing";
import { BottomNav } from "./BottomNav";
import { MoveHome } from "./MoveHome";
import { SyncEngine } from "./SyncEngine";
// For its listeners: the install prompt can fire before Home ever mounts.
import "@/lib/installPrompt";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <UserProvider>
      <SyncEngine />
      <MoveHome />
      <Shell>{children}</Shell>
    </UserProvider>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, ready } = useUser();
  const entry = useEntry();

  if (!user) {
    // While we find out whether there's an account, "/" holds both pages and
    // CSS shows the likelier one. The landing page keeps its place in the
    // tree when the answer comes, and with it whatever was tapped meanwhile.
    if (pathname === "/" && entry.kind === "landing") {
      return (
        <>
          {!ready && (
            <div className="boot-app">
              <AppFrame pathname={pathname}>{children}</AppFrame>
            </div>
          )}
          <div className={ready ? undefined : "boot-landing"}>
            <Landing />
          </div>
        </>
      );
    }
    if (ready) {
      return (
        <Onboarding
          // Back and Forward move between the two.
          key={entry.kind}
          join={entry.kind === "join"}
          program={entry.kind === "join" ? entry.program : undefined}
          onLeave={pathname === "/" && !isStandalone() ? () => openEntry({ kind: "landing" }) : undefined}
        />
      );
    }
  }

  return <AppFrame pathname={pathname}>{children}</AppFrame>;
}

/** The shell renders immediately — pages show their skeletons while the
 * provider boots. No full-screen spinner, no blank frames. */
function AppFrame({ pathname, children }: { pathname: string | null; children: ReactNode }) {
  const isWorkout = pathname?.startsWith("/workout");
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main
        key={pathname}
        className={`flex-1 ${
          // Workout: no top padding — its sticky header pads for the safe
          // area itself, so padding here would double-count the notch.
          isWorkout ? "pb-6" : "pb-32 pt-[max(env(safe-area-inset-top),12px)]"
        } pl-[max(env(safe-area-inset-left),16px)] pr-[max(env(safe-area-inset-right),16px)]`}
      >
        {children}
      </main>
      {!isWorkout && <BottomNav />}
    </div>
  );
}
