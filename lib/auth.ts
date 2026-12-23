import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/** One owner, one password. The cookie is an expiry time signed with SESSION_SECRET. */
const COOKIE = "sh_session";
const DAYS = 30;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Constant-time comparison. An unset secret never matches. */
export function secretMatches(given: string, expected: string | undefined) {
  return Boolean(expected) && timingSafeEqual(digest(given), digest(expected!));
}

export const bearer = (request: Request) => (request.headers.get("authorization") ?? "").replace(/^Bearer /, "").trim();

function sign(expires: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Set SESSION_SECRET (run npm run setup).");
  // The password is part of the key, so changing it signs every browser out.
  return createHmac("sha256", `${secret}:${process.env.APP_PASSWORD}`).update(expires).digest("base64url");
}

export async function signIn(password: string) {
  if (!secretMatches(password, process.env.APP_PASSWORD)) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return false;
  }
  const expires = String(Date.now() + DAYS * 86_400_000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DAYS * 86_400,
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}

export async function requireOwner() {
  const [expires, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!signature || Number(expires) < Date.now() || !secretMatches(signature, sign(expires))) redirect("/login");
}
