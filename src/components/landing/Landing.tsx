"use client";

/** What rampset.app is, for someone who's never seen it. Shown at "/" on a
 * device without an account (AppShell); prerendered, so it's also what a
 * search engine reads. */

import { Barlow_Condensed } from "next/font/google";
import { openEntry } from "@/lib/entry";
import { LiveBar } from "./LiveBar";
import s from "./Landing.module.css";

// Not preloaded: the layout is shared, and the app itself never uses it.
const display = Barlow_Condensed({ weight: "800", subsets: ["latin"], preload: false, variable: "--font-display" });

const PROGRAMS = [
  {
    id: "5x5",
    name: "StrongLifts 5×5",
    pick: "Add weight every session",
    who: "For starting out, or starting again.",
    how: "Two workouts that alternate, three days a week. You squat every session and add weight whenever you get all your reps.",
  },
  {
    id: "madcow",
    name: "Madcow 5×5",
    pick: "Add weight every week",
    who: "For when adding weight every session stops working.",
    how: "A heavy, a light and an intensity day. Sets ramp up to one top set, and Friday's decides next week's weights.",
  },
  {
    id: "routine",
    name: "Make your own",
    pick: "Any days, any exercises",
    who: "For a split you already like.",
    how: "Build the days and exercises yourself. Each set starts from what you did last time.",
  },
] as const;

/** The same facts for search engines, as schema.org data. */
const ABOUT = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Rampset",
  url: "https://rampset.app/",
  description:
    "A free workout log for barbell training: 5x5, Madcow or your own routine, with the next weight and the plates to load worked out.",
  applicationCategory: "HealthApplication",
  operatingSystem: "iOS, Android, any modern browser",
  image: "https://rampset.app/landing/og.png",
  screenshot: "https://rampset.app/landing/workout.png",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  sameAs: ["https://github.com/isaacrowntree/rampset"],
});

export function Landing() {
  const join = () => openEntry({ kind: "join" });
  return (
    <div className={`${s.screen} ${display.variable}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ABOUT }} />
    <div className={s.page}>
      <header className={s.top}>
        <p className={s.brand}>
          <svg viewBox="0 0 64 64" width="28" height="28" fill="none" stroke="var(--plate-20)" aria-hidden>
            <circle cx="32" cy="32" r="24" strokeWidth="7" />
            <circle cx="32" cy="32" r="5.5" strokeWidth="2.5" />
          </svg>
          Rampset
        </p>
        <button className={s.quiet} onClick={() => openEntry({ kind: "sign-in" })}>
          Sign in
        </button>
      </header>

      <main>
        <div className={s.hero}>
          <h1 className={s.headline}>StrongLifts, Madcow, or make your own.</h1>
          <p className={s.lede}>
            Rampset is a free workout log for barbell training. It works out your next weight and the
            plates to load. Pick a program to start.
          </p>
          <ul className={s.picks}>
            {PROGRAMS.map((p) => (
              <li key={p.id}>
                <button onClick={() => openEntry({ kind: "join", program: p.id })}>
                  <span>{p.name}</span> {p.pick}
                </button>
              </li>
            ))}
          </ul>
          <p className={s.small}>No password, no ads, no subscription.</p>
        </div>

        <LiveBar />

        <section className={s.split}>
          <div>
            <h2 className={s.title}>Made for the gym floor</h2>
            <dl className={s.facts}>
              <div>
                <dt>No signal needed</dt>
                <dd>The whole workout runs on your phone, basement gyms included. It syncs when you&apos;re back online.</dd>
              </div>
              <div>
                <dt>Rest timer that starts itself</dt>
                <dd>Log a set and the clock is running. It rings when it&apos;s time to lift.</dd>
              </div>
              <div>
                <dt>Warm-ups worked out</dt>
                <dd>From the empty bar to your working weight, with the plates for each step.</dd>
              </div>
              <div>
                <dt>It knows when to back off</dt>
                <dd>Miss reps at the same weight three times and it drops 10% so you can build up again.</dd>
              </div>
            </dl>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- a static file; nothing to optimise */}
          <img className={s.shot} src="/landing/workout.png" width={786} height={1704} loading="lazy"
            alt="A workout in progress: three squat sets at 100 kg done, bench press and barbell row still to do, and a rest timer running" />
        </section>

        <section>
          <h2 className={s.title}>Which one is for you?</h2>
          <ul className={s.programs}>
            {PROGRAMS.map((p) => (
              <li key={p.id}>
                <h3>{p.name}</h3>
                <p>
                  <strong>{p.who}</strong> {p.how}
                </p>
                <button
                  className={s.quiet}
                  aria-label={`Start with ${p.name}`}
                  onClick={() => openEntry({ kind: "join", program: p.id })}
                >
                  Start with this
                </button>
              </li>
            ))}
          </ul>
          <p className={s.small}>You can switch any time and keep your history. Weights are in kilograms.</p>
        </section>

        <section className={`${s.split} ${s.flip}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
          <img className={s.shot} src="/landing/progress-squat.png" width={786} height={1704} loading="lazy"
            alt="Squat progress: a personal best marked with a gold star, above rising charts for top set, estimated one-rep max and volume" />
          <div>
            <h2 className={s.title}>Your training history stays yours</h2>
            <dl className={s.facts}>
              <div>
                <dt>Bring it with you</dt>
                <dd>Import years of workouts from a StrongLifts or Strong export.</dd>
              </div>
              <div>
                <dt>See it add up</dt>
                <dd>Top sets, estimated one-rep max and volume for every lift, with a star for each new best.</dd>
              </div>
              <div>
                <dt>Take it away again</dt>
                <dd>Download everything as a file whenever you like, or delete your account and it&apos;s gone.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className={s.closing}>
          <h2 className={s.headline}>Log your next workout here.</h2>
          <div className={s.pitch}>
            <p>
              Your account is a passkey, so you sign in with Face ID or a fingerprint. Then add Rampset to
              your home screen, on iPhone or Android, and it opens like any other app.
            </p>
            <button className={s.go} onClick={join}>
              Create account
            </button>
          </div>
        </section>
      </main>

      <footer className={s.foot}>
        <ul>
          <li><a href="https://isaacrowntree.github.io/rampset/">How it works</a></li>
          <li><a href="https://isaacrowntree.github.io/rampset/#self-host">Run your own copy</a></li>
          <li><a href="https://github.com/isaacrowntree/rampset">Source code on GitHub</a></li>
        </ul>
        <p>The original Rampset: free, open source, and in your browser since July 2026.</p>
        <p>
          Rampset is an independent open-source project, not affiliated with or endorsed by StrongLifts
          or Madcow.
        </p>
      </footer>
    </div>
    </div>
  );
}
