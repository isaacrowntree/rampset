"use client";

/** At Rampset's old address: take the lifter to the new one, once nothing on
 * this device would be left behind. The new address can't read this one's
 * storage, so what isn't on the server by then is lost to them. */

import { db } from "@/db/db";
import { legacyProfiles, unsyncedCount } from "@/db/account";
import { getActiveWorkout } from "@/db/activeWorkout";
import { backupToCloud } from "@/lib/cloudBackup";
import { syncFor } from "@/lib/syncFor";
import type { User } from "@/lib/types";

/** True when it's safe to go: everything here is on the server, or there was
 * nothing here. False leaves them in the old app, which still works; the next
 * launch tries again. */
export async function readyToMove(user: User | null, signedIn: boolean): Promise<boolean> {
  // Lifters from before accounts live only on this device.
  if ((await legacyProfiles()).some((p) => p.workouts > 0)) return false;
  if (!user) return true;
  if (!signedIn) return false;
  if (await getActiveWorkout(user.id)) return false;
  await syncFor(user).now({ force: true });
  if ((await unsyncedCount(user.id)) > 0) return false;
  // Program edits aren't in the sync journal; the backup carries them.
  if (!(await backupToCloud(user.id)).ok) return false;
  // A workout started while that uploaded.
  return !(await getActiveWorkout(user.id)) && (await db.outbox.where({ userId: user.id }).count()) === 0;
}
