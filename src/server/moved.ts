/** Moving Rampset to a new address.
 *
 * A passkey only works for the hostname it was made on, and what's on the
 * device belongs to the origin that stored it. So a move is three things: the
 * old address vouches for the new one (WebAuthn related origins), the new one
 * accepts old passkeys to sign in once and add its own, and the old app sends
 * its lifters across after uploading what they have (src/lib/moveHome.ts).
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

/** /.well-known/webauthn at the old address: browsers read it before letting
 * the new one use the old one's passkeys. Null for any other request. */
export function relatedOrigins(url: string, env: MoveEnv): Response | null {
  if (new URL(url).pathname !== "/.well-known/webauthn") return null;
  const { movedTo } = moveFor(url, env);
  return movedTo ? Response.json({ origins: [movedTo] }) : null;
}
