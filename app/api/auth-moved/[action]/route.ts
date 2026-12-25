/** Signing in at the new address with a passkey made at the old one
 * (src/server/moved.ts). Sign-in only: everything after it, starting with
 * adding a passkey for this address, is /api/auth. */

import { previousAddressAuth } from "@/server/auth/deps";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const auth = action === "login-options" || action === "login-verify" ? previousAddressAuth(req) : null;
  return (await auth?.handle(req)) ?? Response.json({ error: "Not found" }, { status: 404 });
}
