"use client";

/** Switch a user's active program to another template — WITHOUT touching
 * their history. Workouts, sets and exercises are preserved; only the
 * program/day/programExercise rows are replaced, and the old ones are saved
 * whole (Program.saved). Switching back restores them: added exercises, edited
 * sets, a routine built by hand, and the weights of lifts the program in
 * between didn't have. Exercises resolve by name, so a shared lift (Squat,
 * Bench…) keeps its logged history and progress chart, and its current
 * working weight carries across. */

import { db } from "./db";
import type { Exercise, Program, ProgramExercise, SavedProgram } from "@/lib/types";
import {
  getTemplate,
  slugName,
  type ProgramTemplate,
} from "@/lib/programTemplates";

const DEFAULT_INCREMENT = 2.5;
const DEFAULT_DELOAD_PCT = 0.1;
const DEFAULT_DELOAD_FAILS = 3;

export function exerciseId(userId: string, name: string): string {
  return `ex-${userId}-${slugName(name)}`;
}

/** Heaviest working weight logged per exercise across the current program —
 * carried forward so a switch never loses your progress. */
export async function captureWorkingWeights(
  userId: string,
): Promise<Map<string, number>> {
  const program = await db.programs.where({ userId }).first();
  const weights = new Map<string, number>();
  if (!program) return weights;
  const dayIds = (await db.programDays.where({ programId: program.id }).toArray()).map(
    (d) => d.id,
  );
  const pes = await db.programExercises.where("programDayId").anyOf(dayIds).toArray();
  for (const pe of pes) {
    if (pe.workingWeightKg === undefined) continue;
    const prev = weights.get(pe.exerciseId);
    // Keep the heaviest (works for assisted negatives too: less assistance).
    if (prev === undefined || pe.workingWeightKg > prev) {
      weights.set(pe.exerciseId, pe.workingWeightKg);
    }
  }
  return weights;
}

/** The user's exercise for each name. By name, not by the id a template would
 * give it: exercises from before templates, and ones the lifter added, have
 * random ids. Of two with one name, the one that's been trained wins. */
export async function exercisesByName(userId: string): Promise<Map<string, string>> {
  const byName = new Map<string, { id: string; sets: number }>();
  for (const e of await db.exercises.where({ userId }).toArray()) {
    const sets = await db.sets.where({ exerciseId: e.id }).count();
    const prev = byName.get(slugName(e.name));
    if (!prev || sets > prev.sets) byName.set(slugName(e.name), { id: e.id, sets });
  }
  return new Map([...byName].map(([name, e]) => [name, e.id]));
}

/** Which template a program came from. Ones from before templates only say so
 * in their id. */
export function templateOf(program: Program): string {
  const [, fromId] = program.id.match(/^program-(.+)$/) ?? [];
  return program.templateId ?? fromId?.replace(`-${program.userId}`, "") ?? program.id;
}

async function snapshot({ saved: _, ...program }: Program): Promise<SavedProgram> {
  const days = await db.programDays.where({ programId: program.id }).toArray();
  const exercises = await db.programExercises.where("programDayId").anyOf(days.map((d) => d.id)).toArray();
  return { program, days, exercises };
}

const heaviest = (pes: ProgramExercise[]): Map<string, number> => {
  const weights = new Map<string, number>();
  for (const { exerciseId: id, workingWeightKg: kg } of pes) {
    if (kg !== undefined && kg > (weights.get(id) ?? -Infinity)) weights.set(id, kg);
  }
  return weights;
};

/** Put a saved program back, with any weight that has moved since. */
async function restoreSaved(old: SavedProgram, carried: Map<string, number>): Promise<string> {
  const was = heaviest(old.exercises);
  await db.programs.put(old.program);
  await db.programDays.bulkPut(old.days);
  await db.programExercises.bulkPut(
    old.exercises.map((pe) => {
      const now = carried.get(pe.exerciseId);
      // Unmoved: leave each day's own weight, which can differ (A and B).
      return pe.workingWeightKg === undefined || now === undefined || now === was.get(pe.exerciseId)
        ? pe
        : { ...pe, workingWeightKg: now };
    }),
  );
  return old.program.id;
}

/** Build fresh program/day/programExercise rows from a template. Reuses
 * existing exercises by id; only adds ones that don't exist yet. Returns the
 * new program id. Runs inside the caller's transaction. */
export async function buildProgramFromTemplate(
  userId: string,
  template: ProgramTemplate,
  carriedWeights: Map<string, number> = new Map(),
): Promise<string> {
  const programId = `program-${template.id}-${userId}`;
  const program: Program = {
    id: programId,
    userId,
    name: template.name,
    mode: template.mode,
    templateId: template.id,
  };
  await db.programs.put(program);

  const days = template.days.map((d, i) => ({
    id: `day-${template.id}-${d.key}-${userId}`,
    programId,
    position: i,
    name: d.name,
  }));
  await db.programDays.bulkPut(days);

  const known = await exercisesByName(userId);
  const newExercises: Exercise[] = [];
  const pes: ProgramExercise[] = [];
  for (let di = 0; di < template.days.length; di++) {
    const day = template.days[di];
    for (let pos = 0; pos < day.exercises.length; pos++) {
      const te = day.exercises[pos];
      const exId = known.get(slugName(te.name)) ?? exerciseId(userId, te.name);
      if (!known.has(slugName(te.name))) {
        known.set(slugName(te.name), exId);
        newExercises.push({
          id: exId,
          userId,
          name: te.name,
          kind: te.kind,
          restSeconds: te.restSeconds ?? 90,
        });
      }
      const weighted = te.kind === "weighted";
      const increment = te.incrementKg ?? (weighted ? DEFAULT_INCREMENT : 0);
      pes.push({
        id: `pe-${days[di].id}-${pos}`,
        programDayId: days[di].id,
        exerciseId: exId,
        position: pos,
        sets: te.sets,
        targetReps: te.kind === "timed" ? undefined : te.reps,
        targetSeconds: te.kind === "timed" ? te.seconds : undefined,
        ...(weighted
          ? {
              workingWeightKg: carriedWeights.get(exId) ?? te.startKg ?? 0,
              incrementKg: increment,
              deloadPct: DEFAULT_DELOAD_PCT,
              deloadAfterFails: DEFAULT_DELOAD_FAILS,
            }
          : { incrementKg: increment }),
        ...(te.restSeconds !== undefined ? { restSeconds: te.restSeconds } : {}),
        ...(te.madcowRole
          ? { madcowRole: te.madcowRole, madcowProgresses: te.madcowProgresses ?? false }
          : {}),
      });
    }
  }
  if (newExercises.length) await db.exercises.bulkAdd(newExercises);
  await db.programExercises.bulkPut(pes);
  return programId;
}

/** Replace the user's active program with the given template. History
 * (workouts, sets) and exercise identities are untouched. */
export async function switchProgram(
  userId: string,
  templateId: string,
): Promise<void> {
  const template = getTemplate(templateId);
  if (!template) throw new Error(`Unknown program template: ${templateId}`);

  await db.transaction(
    "rw",
    [db.programs, db.programDays, db.programExercises, db.exercises, db.sets],
    async () => {
      const oldPrograms = await db.programs.where({ userId }).toArray();
      const current = oldPrograms[0];
      const saved: Record<string, SavedProgram> = { ...current?.saved };
      let carried = await captureWorkingWeights(userId);
      if (current) {
        // Last in, so its weights are the newest below.
        delete saved[templateOf(current)];
        saved[templateOf(current)] = await snapshot(current);
      }

      // Remove ONLY the old program structure — never exercises/workouts/sets.
      for (const p of oldPrograms) {
        const dayIds = (await db.programDays.where({ programId: p.id }).toArray()).map(
          (d) => d.id,
        );
        await db.programExercises.where("programDayId").anyOf(dayIds).delete();
        await db.programDays.where({ programId: p.id }).delete();
      }
      await db.programs.where({ userId }).delete();

      // Choosing the program you're on starts it over from its template.
      const back = current && templateOf(current) === templateId ? undefined : saved[templateId];
      delete saved[templateId];
      let programId: string;
      if (back) {
        // A routine has no progression: its weights are where a lift started,
        // not where it's got to.
        if (current?.mode === "routine") carried = new Map();
        programId = await restoreSaved(back, carried);
      } else {
        // A lift the current program lacks keeps the weight it last had.
        const last = Object.values(saved).flatMap((p) =>
          p.program.mode === "routine" ? [] : [...heaviest(p.exercises)],
        );
        programId = await buildProgramFromTemplate(
          userId,
          template,
          new Map(current?.mode === "routine" ? [...carried, ...last] : [...last, ...carried]),
        );
      }
      await db.programs.update(programId, { templateId, saved });
    },
  );
}
