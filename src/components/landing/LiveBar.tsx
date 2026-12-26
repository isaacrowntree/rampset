"use client";

/** The landing page's hero: a squat session you can finish. Log the sets and
 * the bar reloads for next time, by the app's own rules — nextWorkingWeight,
 * platesPerSide and the set buttons are the ones the workout screen uses. */

import { useId, useState } from "react";
import { SetPlate } from "@/components/SetPlate";
import { loadColor, platesPerSide, PLATE_COLORS } from "@/lib/plates";
import { nextWorkingWeight } from "@/lib/progression";
import s from "./Landing.module.css";

const REPS = 5;
const RULE = { incrementKg: 2.5, deloadPct: 0.1, deloadAfterFails: 3 };
/** Mid-session: the filled sets show what the empty ones are for. */
const OPENING: (number | null)[] = [5, 5, 5, null, null];
const FRESH: (number | null)[] = [null, null, null, null, null];

const SIZE: Record<number, [w: number, h: number]> = {
  25: [30, 200],
  20: [26, 200],
  15: [22, 200],
  10: [18, 200],
  5: [14, 126],
  2.5: [12, 100],
  1.25: [10, 80],
};
const SLEEVE_W = 170;
const MID = 105;

/** One end of the bar, drawn as the right-hand one. */
function Sleeve({ plates, side }: { plates: number[]; side: "left" | "right" }) {
  const id = useId();
  const placed = plates.reduce<{ p: number; at: number }[]>((all, p) => {
    const last = all.at(-1);
    return [...all, { p, at: last ? last.at + SIZE[last.p][0] + 3 : 14 }];
  }, []);
  const last = placed.at(-1);
  return (
    <svg
      viewBox={`0 0 ${SLEEVE_W} ${MID * 2}`}
      className={s.sleeve}
      style={side === "left" ? { transform: "scaleX(-1)" } : undefined}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}steel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d1d1d6" />
          <stop offset="0.45" stopColor="#8e8e93" />
          <stop offset="1" stopColor="#48484a" />
        </linearGradient>
        <linearGradient id={`${id}sheen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="0.2" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.6" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.34" />
        </linearGradient>
      </defs>
      <rect x="8" y={MID - 9} width={SLEEVE_W - 12} height="18" rx="4" fill={`url(#${id}steel)`} />
      <rect x="0" y={MID - 20} width="11" height="40" rx="3" fill={`url(#${id}steel)`} />
      {placed.map(({ p, at }, i) => {
        const [w, h] = SIZE[p];
        const box = { x: at, y: MID - h / 2, width: w, height: h, rx: 5 };
        return (
          <g key={`${i}-${p}`} className="plate-on" style={{ animationDelay: `${i * 70}ms` }}>
            <rect {...box} fill={PLATE_COLORS[p]} />
            <rect {...box} fill={`url(#${id}sheen)`} />
          </g>
        );
      })}
      {last && (
        <rect x={last.at + SIZE[last.p][0] + 4} y={MID - 16} width="11" height="32" rx="3" fill={`url(#${id}steel)`} />
      )}
    </svg>
  );
}

export function LiveBar() {
  const [weightKg, setWeightKg] = useState(97.5);
  const [reps, setReps] = useState(OPENING);

  const plates = platesPerSide(weightKg, 20) ?? [];
  const tone = loadColor(weightKg);
  const finished = reps.every((r) => r !== null);
  const success = reps.every((r) => r === REPS);
  const nextKg = nextWorkingWeight(RULE, [{ weightKg, success }]) ?? weightKg;
  const upNext = reps.indexOf(null);

  return (
    <section className={s.live} aria-label="Try it: a squat session">
      <div
        className={s.barbell}
        role="img"
        aria-label={`A barbell loaded to ${weightKg} kg: ${plates.join(", ")} on each side`}
      >
        <Sleeve plates={plates} side="left" />
        <div className={s.shaft} />
        <Sleeve plates={plates} side="right" />
      </div>
      <div className={s.session}>
        <h2 className={s.demo}>Five sets, then a little heavier.</h2>
        <p className={s.load}>
          Squat <strong>{weightKg} kg</strong>
        </p>
        <div className={s.sets}>
          {reps.map((r, i) => (
            <SetPlate
              key={i}
              target={REPS}
              value={r}
              tone={tone}
              upNext={i === upNext}
              onChange={(v) => setReps(reps.map((old, j) => (j === i ? v : old)))}
            />
          ))}
        </div>
        <div className={s.outcome} aria-live="polite">
          {!finished ? (
            <p>Try it: tap the last two sets to finish.</p>
          ) : (
            <>
              <p>
                {success
                  ? `Every rep done, so next time it's ${nextKg} kg.`
                  : `A few reps short, so next time it's ${nextKg} kg again.`}
              </p>
              <button
                className={s.nextSession}
                onClick={() => {
                  setWeightKg(nextKg);
                  setReps(FRESH);
                }}
              >
                Load {nextKg} kg
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
