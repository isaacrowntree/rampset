import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const now = vi.fn(async () => 0);
const backupToCloud = vi.fn(async () => ({ ok: true }));
vi.mock("@/lib/syncFor", () => ({ syncFor: () => ({ now }) }));
vi.mock("@/lib/cloudBackup", () => ({ backupToCloud }));

const { db } = await import("@/db/db");
const { activeWorkoutKey } = await import("@/db/activeWorkout");
const { readyToMove } = await import("./moveHome");

const USER = { id: "u_1", email: "", name: "Sam", accent: "blue", unit: "kg", theme: "dark" } as const;
const workout = (id: string, userId: string) => ({ id, userId, date: "2026-12-26", startTs: 1 }) as never;

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.clear();
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe("readyToMove", () => {
  it("goes at once when the device holds nothing", async () => {
    expect(await readyToMove(null, false)).toBe(true);
    expect(backupToCloud).not.toHaveBeenCalled();
  });

  it("syncs and backs up first", async () => {
    expect(await readyToMove(USER, true)).toBe(true);
    expect(now).toHaveBeenCalledWith({ force: true });
    expect(backupToCloud).toHaveBeenCalledWith("u_1");
  });

  it("stays while a workout hasn't reached the server", async () => {
    await db.outbox.add({ userId: "u_1", opId: "w", kind: "finishedWorkout", payload: {} } as never);
    expect(await readyToMove(USER, true)).toBe(false);
  });

  it("stays when the backup fails, or nobody is signed in to make one", async () => {
    backupToCloud.mockResolvedValueOnce({ ok: false });
    expect(await readyToMove(USER, true)).toBe(false);
    expect(await readyToMove(USER, false)).toBe(false);
  });

  it("stays mid-workout", async () => {
    await db.workouts.add(workout("w1", "u_1"));
    localStorage.setItem(activeWorkoutKey("u_1"), "w1");
    expect(await readyToMove(USER, true)).toBe(false);
    expect(now).not.toHaveBeenCalled();
  });

  it("stays while a lifter from before accounts has history only here", async () => {
    await db.users.add({ ...USER, id: "old-profile" });
    await db.workouts.add(workout("w1", "old-profile"));
    expect(await readyToMove(null, false)).toBe(false);
  });
});
