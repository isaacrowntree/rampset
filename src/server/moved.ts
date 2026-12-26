/** Moving Rampset to a new address.
 *
 * A passkey only works for the hostname it was made on, and what's on the
 * device belongs to the origin that stored it. So a move is three things: the
 * old address vouches for the new one (WebAuthn related origins), the new one
 * accepts old passkeys to sign in once and add its own, and every page of the
 * old one redirects. (An old app opened from its offline copy uploads what it
 * has, then goes too: src/lib/moveHome.ts.)
 *
 * Set by two vars, APP_ORIGIN and PREVIOUS_ORIGIN. Without both, none of this
 * exists — a fresh self-host has never moved. */

export interface MoveEnv {
  /** Where Rampset lives now, e.g. https://rampset.app */
  APP_ORIGIN?: string;
  /** Where it used to, e.g. https://liftlog.example.com */
  PREVIOUS_ORIGIN?: string;
}

export interface Move {
  /** Asked at the old address: where to go. */
  movedTo?: string;
  /** Asked at the new address: the old hostname, whose passkeys still work. */
  movedFrom?: string;
}

/** What a move means for the address this request came to. */
export function moveFor(url: string, env: MoveEnv): Move {
  if (!env.APP_ORIGIN || !env.PREVIOUS_ORIGIN) return {};
  const { origin } = new URL(url);
  if (origin === env.PREVIOUS_ORIGIN) return { movedTo: env.APP_ORIGIN };
  if (origin === env.APP_ORIGIN) return { movedFrom: new URL(env.PREVIOUS_ORIGIN).hostname };
  return {};
}

/** The redirect for a page at the old address; null for anything else. Not the
 * API: an app still open there, or opened offline, has workouts to upload.
 *
 * no-store, so browsers ask each time and the move can be undone; search
 * engines still read the 301 as permanent. */
export function movedPage(url: string, env: MoveEnv): Response | null {
  const { movedTo } = moveFor(url.replace(/^http:/, "https:"), env);
  const { pathname, search } = new URL(url);
  if (!movedTo || pathname.startsWith("/api/") || pathname === "/.well-known/webauthn") return null;
  // Whoever still comes here has an account to bring, which starts at sign-in.
  const to = pathname === "/" && !search ? "/?sign-in" : pathname + search;
  return new Response(null, { status: 301, headers: { Location: movedTo + to, "Cache-Control": "no-store" } });
}

/** /.well-known/webauthn at the old address: browsers read it before letting
 * the new one use the old one's passkeys. Null for any other request. */
export function relatedOrigins(url: string, env: MoveEnv): Response | null {
  if (new URL(url).pathname !== "/.well-known/webauthn") return null;
  const { movedTo } = moveFor(url, env);
  return movedTo ? Response.json({ origins: [movedTo] }) : null;
}
