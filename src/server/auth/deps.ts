/** Sign-in, wired to the Worker's bindings. The logic is durable-auth; this
 * is Rampset's choices for it. Every binding but AUTH is optional — a fresh
 * self-host works with none of them and grows features as they're added. */

import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  authStoreFrom,
  cloudflareEmail,
  createAuth,
  rateLimitBinding,
  turnstileVerifier,
  type Auth,
  type AuthNamespace,
  type EmailBinding,
  type RateLimitBinding,
} from "durable-auth/server";
import type { BackupBucket } from "@/server/backupStore";
import { parseProfile, type Profile } from "./parseProfile";
import { deleteUserData, type UserDataEnv } from "./userData";
import { securityNotice } from "./securityNotice";
import { sameOrigin, wrongAccount } from "./requestChecks";
import { moveFor, type Move, type MoveEnv } from "@/server/moved";

interface AuthEnv extends MoveEnv {
  AUTH?: AuthNamespace;
  EMAIL?: EmailBinding;
  /** The From address for codes, e.g. noreply@your-domain. Its domain must be
   * onboarded to Cloudflare Email Sending. */
  EMAIL_FROM?: string;
  /** The key recovery codes are hashed under; 32+ characters. Email recovery
   * stays off without it: `openssl rand -base64 32 | wrangler secret put
   * AUTH_CODE_SECRET`. */
  AUTH_CODE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  AUTH_LIMITER?: RateLimitBinding;
  API_LIMITER?: RateLimitBinding;
  BACKUPS?: BackupBucket;
}

/** However much a session is used, it ends this long after sign-in: a copied
 * cookie can't outlive it. Signing back in is one passkey tap. */
const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

function env(): AuthEnv {
  return getCloudflareContext().env as AuthEnv;
}

/** Null when the server has no AUTH binding (`next dev`): the app then lives
 * on the device alone. */
export function rampsetAuth(at: { basePath: string; rpID?: string; origins?: string[] } = { basePath: "/api/auth" }): Auth<Profile> | null {
  const e = env();
  if (!e.AUTH) return null;
  const store = e.AUTH;
  const email = e.EMAIL && e.EMAIL_FROM ? { binding: e.EMAIL, from: e.EMAIL_FROM } : null;
  return createAuth<Profile>({
    store: e.AUTH,
    rpName: "Rampset",
    ...at,
    cookieName: "rampset_session",
    maxNameLength: 40,
    parseProfile,
    sendCode:
      email && e.AUTH_CODE_SECRET ? cloudflareEmail(email.binding, { from: email.from, appName: "Rampset" }) : undefined,
    codeSecret: e.AUTH_CODE_SECRET,
    turnstile:
      e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY
        ? { siteKey: e.TURNSTILE_SITE_KEY, verify: turnstileVerifier(e.TURNSTILE_SECRET_KEY, { checkAction: true }) }
        : undefined,
    rateLimit: e.AUTH_LIMITER ? rateLimitBinding(e.AUTH_LIMITER) : undefined,
    waitUntil: (work) => getCloudflareContext().ctx.waitUntil(work),
    onDeleteAccount: (userId) => deleteUserData(e as UserDataEnv, userId),
    sessionMaxAgeMs: SESSION_MAX_AGE_MS,
    onSecurityEvent: email
      ? securityNotice({
          email: email.binding,
          from: email.from,
          recoveryEmail: async (userId) => (await authStoreFrom(store).account(userId))?.email ?? null,
        })
      : undefined,
  });
}

/** Whether this address is one Rampset moved from, or to. */
export const moveAt = (req: Request): Move => moveFor(req.url, env());

/** Sign-in at the new address with the old one's passkeys; null anywhere
 * else. Same accounts, same session cookie. */
export function previousAddressAuth(req: Request): Auth<Profile> | null {
  const { movedFrom } = moveAt(req);
  if (!movedFrom) return null;
  return rampsetAuth({ basePath: "/api/auth-moved", rpID: movedFrom, origins: [new URL(req.url).origin] });
}

/** The signed-in account behind a sync or backup request, or a Response to
 * send back instead. Also where per-account API rate limiting lives. */
export async function requireAccount(req: Request): Promise<string | Response> {
  const auth = rampsetAuth();
  if (!auth) return Response.json({ error: "Accounts not configured" }, { status: 503 });
  if (!sameOrigin(req)) return Response.json({ error: "Cross-origin request refused" }, { status: 403 });
  const session = await auth.session(req);
  if (!session) return Response.json({ error: "Not signed in" }, { status: 401 });
  const mismatch = wrongAccount(req, session.userId);
  if (mismatch) return mismatch;

  const api = env().API_LIMITER;
  if (api && !(await rateLimitBinding(api)(`api:${session.userId}`))) {
    return Response.json({ error: "Too many requests" }, { status: 429 });
  }
  return session.userId;
}
