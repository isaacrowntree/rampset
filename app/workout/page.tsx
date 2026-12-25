"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useUser } from "@/state/UserContext";
import {
  nextProgramDay,
  startWorkout,
  buildSessionPlan,
  setWorkoutNote,
  saveFinishedWorkout,
  buildEditSession,
  restampWorkoutWeight,
  withExerciseWeight,
  isLatestProgramWorkout,
  workoutSignature,
  type Session,
} from "@/db/session";
import { db } from "@/db/db";
import { ProgressionWorkout } from "@/components/workout/ProgressionWorkout";
import { RoutineWorkout } from "@/components/workout/RoutineWorkout";
import { MadcowWorkout } from "@/components/workout/MadcowWorkout";
import { useRestTimer, RestTimerBar } from "@/components/RestTimer";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { Sheet } from "@/components/Sheet";
import { useWakeLock } from "@/lib/useWakeLock";
import { usePullToDismiss } from "@/lib/usePullToDismiss";
import { activeWorkoutKey } from "@/db/activeWorkout";
import { completeWorkout } from "@/lib/finishFlow";
import { sessionTonnageKg, workSetCount } from "@/lib/workoutStats";
import { markJustFinished } from "@/lib/justFinished";
import { scheduleBackup } from "@/lib/backupAfterEdit";
import { enqueueEditedWorkout } from "@/db/sync";

export default function WorkoutPage() {
  return (
    <Suspense fallback={null}>
      <WorkoutScreen />
    </Suspense>
  );
}

function WorkoutScreen() {
  const { user, ready } = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const requestedDay = params.get("day");
  // A finished workout reopened from History: same screen, but it stays
  // finished — Save replaces Finish, and nothing touches the active pointer.
  const editId = params.get("edit");
  const [session, setSession] = useState<Session | null>(null);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [confirmingFinish, setConfirmingFinish] = useState<{
    workSets: number;
    tonnageKg: number;
  } | null>(null);
  const finishing = useRef(false);
  /** The past workout as it was when opened for editing. */
  const editBaseline = useRef<string | null>(null);
  /** Set before any router.replace out of this screen, so the confirm sheet
   * doesn't also pop a history entry the router already consumed. */
  const navigatingAway = useRef(false);
  const [discardCount, setDiscardCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const timer = useRestTimer();
  /** Editing a past workout runs its own rest timer — a workout split across
   * two days is finished by editing it — unless a live workout is going: the
   * timer is global, and that workout's rest isn't this one's to clobber. */
  const [editRests, setEditRests] = useState(false);
  /** When this edit was opened: the header clock counts from here, not from
   * the past workout's start days ago. */
  const [editOpenedTs] = useState(() => Date.now());
  /** Is the workout being edited its program's latest? Only then does a
   * weight change in the exercise sheet move the program. */
  const [editIsLatest, setEditIsLatest] = useState(false);
  /** Weights corrected in this edit, by exercise id. */
  const editWeights = useRef(new Map<string, number>());
  useWakeLock(session !== null);

  // Pull down from the top to minimize, like Now Playing. Editing a past
  // workout pulls back to History instead.
  const screenRef = useRef<HTMLDivElement>(null);
  usePullToDismiss(
    screenRef,
    () => {
      if (!editId) router.push("/");
      else void saveEdit();
    },
    session !== null && !confirmingFinish && !confirmingDiscard && !noteOpen,
  );

  useEffect(() => {
    if (!ready || !user) return;
    let cancelled = false;
    (async () => {
      if (editId) {
        const past = await db.workouts.get(editId);
        if (
          !past ||
          past.userId !== user.id ||
          past.endTs === undefined ||
          !past.programDayId ||
          !(await db.programDays.get(past.programDayId))
        ) {
          router.replace("/history");
          return;
        }
        const s = await buildEditSession(past);
        editBaseline.current = await workoutSignature(past.id);
        const latest = await isLatestProgramWorkout(past);
        const activeId = localStorage.getItem(activeWorkoutKey(user.id));
        const live = activeId && activeId !== past.id ? await db.workouts.get(activeId) : undefined;
        if (cancelled) return;
        setEditRests(!(live && live.endTs === undefined));
        setEditIsLatest(latest);
        setSession(s);
        return;
      }

      const storageKey = activeWorkoutKey(user.id);
      const activeId = localStorage.getItem(storageKey);
      const active = activeId ? await db.workouts.get(activeId) : undefined;

      if (active && active.endTs === undefined && active.programDayId) {
        // An in-progress workout ALWAYS wins, even if a different day was
        // requested — it must never be finished silently behind the user's
        // back (that skipped the Finish confirm, the congrats, and History).
        // To start a different day, finish or discard this one first.
        const plan = await buildSessionPlan(user.id, active.programDayId);
        if (!cancelled) setSession({ workout: active, ...plan });
        return;
      } else if (activeId) {
        localStorage.removeItem(storageKey);
      }

      const day = requestedDay
        ? await db.programDays.get(requestedDay)
        : await nextProgramDay(user.id);
      if (!day) {
        router.replace("/");
        return;
      }
      if (cancelled) return; // a dead mount must not start anything
      const s = await startWorkout(user.id, day.id);
      if (cancelled) return;
      localStorage.setItem(storageKey, s.workout.id);
      setSession(s);
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, user, requestedDay, editId, router]);

  if (!user || !session) {
    return (
      <div aria-hidden className="pt-[max(env(safe-area-inset-top),16px)] motion-safe:animate-pulse">
        <div className="glass mx-auto mb-6 h-10 w-44 rounded-full" />
        <div className="glass mb-3 h-32" />
        <div className="glass mb-3 h-32" />
        <div className="glass h-32 opacity-60" />
      </div>
    );
  }

  const askFinish = async () => {
    // Editing: an unchanged workout has nothing to confirm — just go back.
    if (editId && (await workoutSignature(session.workout.id)) === editBaseline.current) {
      void saveEdit();
      return;
    }
    const sets = await db.sets.where({ workoutId: session.workout.id }).toArray();
    setConfirmingFinish({
      workSets: workSetCount(sets),
      tonnageKg: sessionTonnageKg(sets),
    });
  };

  const finish = async (tonnageKg: number, workSets: number) => {
    if (finishing.current) return; // double-tap guard
    finishing.current = true;
    timer.stop();
    try {
      // Local commit + congrats + navigation happen instantly; sync/backup are
      // fired detached, so a slow connection can't freeze the Finish flow.
      await completeWorkout(
        { userId: user.id, workoutId: session.workout.id, workSets, tonnageKg },
        {
          navigate: (path) => {
            navigatingAway.current = true;
            router.replace(path);
          },
        },
      );
    } finally {
      // Never latch the button dead: the workout is already committed
      // locally, so a failure here must leave Finish tappable again.
      finishing.current = false;
      setConfirmingFinish(null);
    }
  };

  /** Every way out of editing — Save, Back, pulling down — keeps what was
   * logged, so every way out saves it: to progression, and to every phone.
   * Leaving without a change sends nothing. `confirmed` is the Save confirm
   * sheet's summary, when it came through there. */
  async function saveEdit(confirmed?: { workSets: number; tonnageKg: number }) {
    if (finishing.current || !session || !user) return;
    finishing.current = true;
    // A rest this edit started ends with it — left persisted, it would turn
    // up on the next live workout. A live workout's rest is left alone.
    if (editRests) timer.stop();
    try {
      if ((await workoutSignature(session.workout.id)) !== editBaseline.current) {
        const recomputed = await saveFinishedWorkout(session.workout.id);
        // The correction goes to every phone, not just the next new one.
        await enqueueEditedWorkout(user.id, session.workout.id, recomputed).catch(() => {});
        scheduleBackup(user.id);
        // Saved from the button, through the same confirm as Finish: the same
        // congrats in History too.
        if (confirmed && confirmed.workSets > 0) {
          markJustFinished({ workoutId: session.workout.id, tonnageKg: confirmed.tonnageKg });
        }
      }
      navigatingAway.current = true;
      // From the confirm sheet, its own history entry sits on top of ours.
      leaveEdit(confirmed ? 2 : 1);
    } finally {
      finishing.current = false;
    }
  }

  /** Back out of editing a past workout to History — popping the entry
   * History pushed, or (deep-linked, nothing behind) replacing it. */
  const leaveEdit = (entries: 1 | 2) => {
    if (window.history.length > entries) window.history.go(-entries);
    else router.replace("/history");
  };

  /** Logging a set starts the rest — editing a past workout too, unless a
   * live workout owns the (global) timer. */
  const resting = !editId || editRests;
  const rest = (style: "up" | "down") => (seconds: number) => {
    if (resting) timer.start(seconds, style);
  };

  /** Minimize keeps everything — including an active rest countdown. */
  const minimize = () => {
    router.push("/");
  };

  /** A program edit landed mid-workout (sets/reps/weight from the exercise
   * sheet) — rebuild targets and warmups in place; logged sets live in the
   * DB and are untouched. */
  const refreshPlan = async () => {
    if (editId) {
      // A past workout keeps its own weights: rebuild from its sets, then
      // re-apply weights corrected on exercises with nothing logged yet.
      let s = await buildEditSession(session.workout);
      for (const [exId, kg] of editWeights.current) s = withExerciseWeight(s, exId, kg);
      setSession((cur) => (cur ? { ...s, workout: cur.workout } : cur));
      return;
    }
    const plan = await buildSessionPlan(user.id, session.day.id);
    setSession((s) => (s ? { workout: s.workout, ...plan } : s));
  };

  /** Edit mode: the exercise sheet corrected the weight this workout was
   * lifted at. */
  const editWeight = async (exerciseId: string, kg: number) => {
    await restampWorkoutWeight(session.workout.id, exerciseId, kg);
    editWeights.current.set(exerciseId, kg);
    setSession((s) => (s ? withExerciseWeight(s, exerciseId, kg) : s));
  };

  const openNote = () => {
    setNoteDraft(session.workout.notes ?? "");
    setNoteOpen(true);
  };
  const saveNote = async () => {
    const trimmed = noteDraft.trim();
    await setWorkoutNote(session.workout.id, trimmed);
    setSession((s) => (s ? { ...s, workout: { ...s.workout, notes: trimmed } } : s));
    setNoteOpen(false);
  };

  const askDiscard = async () => {
    const count = await db.sets.where({ workoutId: session.workout.id }).count();
    if (count === 0) {
      await discard();
      return;
    }
    setDiscardCount(count);
    setConfirmingDiscard(true);
  };

  const discard = async () => {
    timer.stop();
    await db.sets.where({ workoutId: session.workout.id }).delete();
    await db.workouts.delete(session.workout.id);
    localStorage.removeItem(activeWorkoutKey(user.id));
    navigatingAway.current = true;
    router.replace("/");
  };

  return (
    // Bottom room for the rest-timer capsule, so it never sits on Finish.
    <div ref={screenRef} className="bg-oled pb-[calc(env(safe-area-inset-bottom)+132px)]">
      <header className="nav-inline sticky top-0 z-40 -mx-4 mb-2 flex items-center gap-1 px-2 pb-1.5 pt-[max(env(safe-area-inset-top),8px)]">
        <button
          onClick={editId ? () => void saveEdit() : minimize}
          aria-label={
            editId ? "Back — logged changes are kept" : "Minimize workout — your progress is kept"
          }
          className="flex h-11 w-11 flex-none items-center justify-center text-accent"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-[17px] font-semibold leading-tight">{session.day.name}</div>
          {editId ? (
            <div className="flex items-center justify-center gap-1 text-[13px] leading-tight text-ink-dim">
              <span>Editing · {formatDate(session.workout.date)} ·</span>
              <ElapsedClock startTs={editOpenedTs} />
            </div>
          ) : (
            <ElapsedClock startTs={session.workout.startTs} />
          )}
        </div>

        <div className="relative flex flex-none items-center">
          <button
            aria-label="Workout options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-11 w-11 items-center justify-center text-accent"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <circle cx="5" cy="12" r="1.9" />
              <circle cx="12" cy="12" r="1.9" />
              <circle cx="19" cy="12" r="1.9" />
            </svg>
          </button>
          {menuOpen && (
            <>
              <button
                aria-hidden
                tabIndex={-1}
                onClick={() => setMenuOpen(false)}
                className="fixed inset-0 z-40 cursor-default"
              />
              <div
                role="menu"
                className="menu-pop menu-surface absolute right-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-[18px] py-1"
              >
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    openNote();
                  }}
                  className={`flex w-full items-center gap-2.5 px-4 py-3 text-left text-[14px] font-medium text-ink ${
                    editId ? "" : "border-b border-line"
                  }`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                  </svg>
                  {session.workout.notes ? "Edit note" : "Workout note"}
                </button>
                {/* A finished workout is synced history — deleting it isn't
                    a discard, so edit mode doesn't offer one. */}
                {!editId && <button
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    void askDiscard();
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-[14px] font-medium text-danger"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                    <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13" />
                  </svg>
                  Discard workout
                </button>}
              </div>
            </>
          )}
        </div>
      </header>

      {session.workout.notes && (
        <button
          onClick={openNote}
          className="mb-3 flex w-full items-start gap-2 glass p-3 text-left"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="mt-0.5 flex-none text-ink-faint" aria-hidden>
            <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
          </svg>
          <span className="flex-1 text-[13px] italic leading-snug text-ink-dim">
            {session.workout.notes}
          </span>
        </button>
      )}

      {session.mode === "progression" ? (
        // SL-style: count up from the set, bell at the suggestion.
        <ProgressionWorkout
          session={session}
          onSetDone={rest("up")}
          onProgramChange={() => void refreshPlan()}
          edit={editId ? { programWeight: editIsLatest, onWeight: editWeight } : undefined}
        />
      ) : session.mode === "madcow" ? (
        // Ramp checklist: prescribed climb, count down the exercise's rest.
        <MadcowWorkout session={session} onSetDone={rest("down")} />
      ) : (
        // Strong-style: count down the exercise's rest, done at zero.
        <RoutineWorkout session={session} onSetDone={rest("down")} />
      )}

      {/* Primary action lives at the end of the set list — finish once the
          last set is logged, rather than reaching for the header. */}
      <button
        onClick={() => void askFinish()}
        className="mt-8 block w-full rounded-full bg-go py-3.5 text-center text-[17px] font-semibold text-on-go"
      >
        {editId ? "Save workout" : "Finish workout"}
      </button>

      {confirmingFinish && (
        <ConfirmSheet
          title={editId ? "Save workout?" : "Finish workout?"}
          body={
            confirmingFinish.workSets === 0
              ? editId
                ? "No sets are logged in this workout."
                : "You haven’t logged any sets, so this workout won’t be saved."
              : `${confirmingFinish.workSets} set${
                  confirmingFinish.workSets === 1 ? "" : "s"
                } logged${
                  confirmingFinish.tonnageKg > 0
                    ? ` · ${Math.round(confirmingFinish.tonnageKg).toLocaleString()}kg moved`
                    : ""
                }. ${session.day.name} will be ${editId ? "updated in" : "saved to"} History.`
          }
          confirmLabel={
            editId ? "Save workout" : confirmingFinish.workSets === 0 ? "Discard workout" : "Finish workout"
          }
          tone={!editId && confirmingFinish.workSets === 0 ? "danger" : "positive"}
          keepHistoryOnUnmount={navigatingAway}
          onConfirm={() =>
            editId
              ? void saveEdit(confirmingFinish).finally(() => setConfirmingFinish(null))
              : void finish(confirmingFinish.tonnageKg, confirmingFinish.workSets)
          }
          onCancel={() => setConfirmingFinish(null)}
        />
      )}

      {confirmingDiscard && (
        <ConfirmSheet
          title="Discard this workout?"
          body={`${discardCount} logged set${discardCount === 1 ? "" : "s"} will be deleted. This can't be undone.`}
          confirmLabel={`Delete ${discardCount} set${discardCount === 1 ? "" : "s"}`}
          keepHistoryOnUnmount={navigatingAway}
          onConfirm={() => void discard()}
          onCancel={() => setConfirmingDiscard(false)}
        />
      )}

      {noteOpen && (
        <Sheet label="Workout note" onClose={() => setNoteOpen(false)}>
          <>
            <h2 className="disp mb-3 text-[19px]">Workout note</h2>
            <textarea
              data-selectable
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="How did it go? Bar speed, aches, PRs, what to change next time…"
              rows={4}
              className="w-full resize-none rounded-[12px] bg-field p-3.5 text-[16px] leading-snug text-ink outline-none placeholder:text-ink-faint focus:ring-2 focus:ring-accent"
            />
            <div className="mt-4 flex gap-3">
              <button
                onClick={() => setNoteOpen(false)}
                className="glass flex-1 rounded-full py-3.5 text-[15px] font-medium text-ink light:bg-accent-soft light:text-(--accent-text) light:shadow-none"
              >
                Cancel
              </button>
              <button
                onClick={() => void saveNote()}
                className="flex-1 rounded-full bg-accent py-3.5 text-[15px] font-semibold text-on-accent"
              >
                Save note
              </button>
            </div>
          </>
        </Sheet>
      )}

      {/* A live workout's running rest isn't shown over a past one. */}
      {resting && <RestTimerBar {...timer} onDismiss={timer.stop} />}
    </div>
  );
}

/** Live workout duration in the header — ticks each second from the start. */
function ElapsedClock({ startTs }: { startTs?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!startTs) return null;
  const s = Math.max(0, Math.floor((now - startTs) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const label =
    h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
      : `${m}:${String(sec).padStart(2, "0")}`;
  // Readable from the bench: rounded tabular digits, not a footnote.
  return <div className="rounded-num text-[13px] leading-tight text-ink-dim">{label}</div>;
}

function formatDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
