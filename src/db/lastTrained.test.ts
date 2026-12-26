/** Going back to where the last workouts left a program, with nothing but the
 * workouts to go on. */

import { describe, it, expect, beforeEach } from "vitest";
import "fake-indexeddb/auto";
import { db } from "./db";
import { seedIfEmpty } from "@/test/seed";
import { startWorkout, logSet, finishWorkout } from "./session";
import { exerciseId, switchProgram } from "./programSwitch";
import { backToLastWorkout, changesSinceLastWorkout } from "./lastTrained";

const USER = "user-1";

const days = async () => {
  const program = await db.programs.where({ userId: USER }).first();
  return db.programDays.where({ programId: program!.id }).sortBy("position");
};
const rowsOf = (dayId: string) => db.programExercises.where({ programDayId: dayId }).sortBy("position");
const summary = async () =>
  Promise.all(
    (await days()).map(async (d) =>
      (await rowsOf(d.id)).map((r) => [r.exerciseId, r.sets, r.targetReps, r.workingWeightKg]),
    ),
  );

/** Every set of the day at target, except the named lifts, which miss one. */
async function train(dayIndex: number, missed: string[] = []) {
  const { workout, exercises } = await startWorkout(USER, (await days())[dayIndex].id);
  for (const { exercise, programExercise: pe } of exercises) {
    for (let i = 0; i < pe.sets; i++) {
      const reps = missed.includes(exercise.name) && i === 0 ? 1 : pe.targetReps;
      await logSet(workout.id, USER, exercise.id, i, {
        weightKg: pe.workingWeightKg,
        reps,
        targetReps: pe.targetReps,
      });
    }
  }
  await finishWorkout(workout.id);
  // Distinct start times, so "latest" is never a tie.
  await db.workouts.update(workout.id, { startTs: (clock += 1000) });
}
let clock = 0;

/** What a switch away and back used to do: the template's lifts only, at its
 * starting weights. */
async function resetToTemplate() {
  await db.programExercises
    .where("programDayId")
    .anyOf((await days()).map((d) => d.id))
    .delete();
  await db.programs.where({ userId: USER }).delete();
  await switchProgram(USER, "5x5");
}

beforeEach(async () => {
  clock = 1_000_000;
  await db.delete();
  await db.open();
  await seedIfEmpty();
  // The seed's extra lifts don't progress; the ones a lifter adds do.
  await db.programExercises.filter((r) => r.workingWeightKg !== undefined && !r.incrementKg).modify({ incrementKg: 2.5 });
});

describe("backToLastWorkout", () => {
  it("brings back the weights and the lifts a reset dropped", async () => {
    await train(0);
    await train(1, ["Overhead press"]);
    const before = await summary();
    await resetToTemplate();
    expect(await summary()).not.toEqual(before);

    const changes = await changesSinceLastWorkout(USER);
    expect(changes.find((c) => c.name === "Bench press")).toEqual({ name: "Bench press", fromKg: 20, toKg: 65 });
    expect(changes.find((c) => c.name === "Dips")).toEqual({ name: "Dips", toKg: 5 });

    await backToLastWorkout(USER);
    expect(await summary()).toEqual(before);
    expect(await changesSinceLastWorkout(USER)).toEqual([]);
  });

  it("reconnects a lift the reset duplicated to its history", async () => {
    const id = exerciseId(USER, "Squat");
    const squat = (await db.exercises.get(id))!;
    await db.exercises.delete(id);
    await db.exercises.add({ ...squat, id: "0legacy" });
    await db.programExercises.where({ exerciseId: id }).modify({ exerciseId: "0legacy" });
    await train(0);
    const before = await summary();
    await db.exercises.add(squat);
    await db.programExercises.where({ exerciseId: "0legacy" }).modify({ exerciseId: id, workingWeightKg: 20 });

    await backToLastWorkout(USER);
    expect(await summary()).toEqual(before);
  });

  it("offers nothing when the program is where it was left", async () => {
    expect(await changesSinceLastWorkout(USER)).toEqual([]);
    await train(0);
    await train(1);
    expect(await changesSinceLastWorkout(USER)).toEqual([]);
  });

  it("offers nothing when another program has been trained since", async () => {
    await train(0);
    await switchProgram(USER, "lite");
    expect(await changesSinceLastWorkout(USER)).toEqual([]);
    await train(0);
    await switchProgram(USER, "5x5");
    expect(await changesSinceLastWorkout(USER)).toEqual([]);
  });
});
