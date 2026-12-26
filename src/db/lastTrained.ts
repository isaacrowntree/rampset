"use client";

/** Put a guided program back to where the last workouts left it, from what's
 * on the phone alone. A program can lose its place — a switch that reset the
 * weights, an edit that went wrong — but the workouts remember: each records
 * what the program prescribed that day, and the working weight is a function
 * of the sets logged. */

import { db } from "./db";
import { exercisesByName } from "./programSwitch";
import { sessionHistory } from "./session";
import { nextWorkingWeight } from "@/lib/progression";
import { slugName } from "@/lib/programTemplates";
import type { ProgramExercise, Workout } from "@/lib/types";

export interface LiftChange {
  name: string;
  /** Absent: the program no longer has the exercise. */
  fromKg?: number;
  /** Absent: an exercise without a weight. */
  toKg?: number;
}

async function plan(userId: string): Promise<{ changes: LiftChange[]; rows: ProgramExercise[] } | null> {
  const program = await db.programs.where({ userId }).first();
  // A routine has no working weights; Madcow's top isn't a function of history.
  if (program?.mode !== "progression") return null;
  const days = await db.programDays.where({ programId: program.id }).sortBy("position");
  const dayIds = days.map((d) => d.id);

  const finished = (await db.workouts.where({ userId }).toArray())
    .filter((w) => w.endTs !== undefined && w.programDayId)
    .sort((a, b) => (a.startTs ?? 0) - (b.startTs ?? 0));
  // Trained on another program since: this one's own workouts are out of date.
  if (!dayIds.includes(finished.at(-1)?.programDayId ?? "")) return null;
  const lastOn = new Map<string, Workout>(finished.map((w) => [w.programDayId!, w]));

  const exercises = new Map((await db.exercises.where({ userId }).toArray()).map((e) => [e.id, e]));
  const byName = await exercisesByName(userId);
  const linked = program.linkedProgression ?? true;

  const rows: ProgramExercise[] = [];
  const changes = new Map<string, LiftChange>();
  for (const day of days) {
    const now = (await db.programExercises.where({ programDayId: day.id }).sortBy("position")).map((pe) => {
      // The one with the history, if a switch made a second of the same name.
      const name = exercises.get(pe.exerciseId)?.name;
      return { ...pe, exerciseId: (name && byName.get(slugName(name))) || pe.exerciseId };
    });
    const last = lastOn.get(day.id);
    const logged = last ? await db.sets.where({ workoutId: last.id }).toArray() : [];

    const then: ProgramExercise[] = [];
    for (const [exerciseId, sets] of Object.entries(last?.prescribedSets ?? {})) {
      const exercise = exercises.get(exerciseId);
      if (!exercise) continue;
      const kept = now.find((pe) => pe.exerciseId === exerciseId);
      if (kept) {
        then.push(kept);
        continue;
      }
      const weighted = exercise.kind === "weighted";
      // Its targets are on its sets: this workout's, or if it was skipped, the
      // last time it was done.
      const target =
        logged.find((s) => s.exerciseId === exerciseId && !s.isWarmup) ??
        (await db.sets.where({ exerciseId }).filter((s) => !s.isWarmup).sortBy("completedTs")).at(-1);
      then.push({
        id: `pe-${day.id}-${exerciseId}`,
        programDayId: day.id,
        exerciseId,
        position: 0,
        sets,
        targetReps: exercise.kind === "timed" ? undefined : (target?.targetReps ?? 5),
        targetSeconds: exercise.kind === "timed" ? target?.targetSeconds : undefined,
        incrementKg: weighted ? 2.5 : 0,
        ...(weighted ? { workingWeightKg: target?.weightKg ?? 0, deloadPct: 0.1, deloadAfterFails: 3 } : {}),
      });
      changes.set(exerciseId, { name: exercise.name });
    }

    const all = [...then, ...now.filter((pe) => !then.includes(pe))];
    for (const [position, pe] of all.entries()) {
      const row = { ...pe, position };
      if (pe.workingWeightKg !== undefined && pe.incrementKg) {
        const next = nextWorkingWeight(
          { incrementKg: pe.incrementKg, deloadPct: pe.deloadPct ?? 0.1, deloadAfterFails: pe.deloadAfterFails ?? 3 },
          await sessionHistory(pe, linked ? dayIds : [day.id]),
        );
        row.workingWeightKg = next ?? pe.workingWeightKg;
        const added = changes.get(pe.exerciseId);
        if (added) added.toKg = row.workingWeightKg;
        else if (row.workingWeightKg !== pe.workingWeightKg) {
          changes.set(pe.exerciseId, {
            name: exercises.get(pe.exerciseId)?.name ?? "",
            fromKg: pe.workingWeightKg,
            toKg: row.workingWeightKg,
          });
        }
      }
      rows.push(row);
    }
  }
  return { changes: [...changes.values()], rows };
}

/** What going back would change; empty when the program is where it was left. */
export async function changesSinceLastWorkout(userId: string): Promise<LiftChange[]> {
  return (await plan(userId))?.changes ?? [];
}

export async function backToLastWorkout(userId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.programs, db.programDays, db.programExercises, db.exercises, db.workouts, db.sets],
    async () => {
      const p = await plan(userId);
      if (p) await db.programExercises.bulkPut(p.rows);
    },
  );
}
