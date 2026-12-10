import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { isDefaultAvatar } from "@/lib/avatar";

export const dynamic = "force-dynamic";

const SESSION_SECRET = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
const SESSION_MAX_AGE = 30 * 24 * 60 * 60;

const COOKIE_NAMES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
] as const;

function cookieNameFor(req: NextRequest): string {
  return req.nextUrl.protocol === "https:" ? COOKIE_NAMES[0] : COOKIE_NAMES[1];
}

type GoogleTokenInfo = {
  aud?: string;
  email?: string;
  email_verified?: string;
  name?: string;
  picture?: string;
  sub?: string;
  iss?: string;
  exp?: string;
};

function allowedAudiences(): Set<string> {
  const out = new Set<string>();
  for (const key of ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_MOBILE_ID", "GOOGLE_CLIENT_ID", "EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID"] as const) {
    const v = process.env[key]?.trim();
    if (v) out.add(v);
  }
  return out;
}

async function verifyGoogleIdToken(idToken: string): Promise<GoogleTokenInfo | null> {
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as GoogleTokenInfo;
    const iss = (data.iss || "").trim();
    if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") return null;
    const aud = (data.aud || "").trim();
    const allowed = allowedAudiences();
    // Require an explicit allowlist (AUTH_GOOGLE_ID / AUTH_GOOGLE_MOBILE_ID).
    if (!aud || allowed.size === 0 || !allowed.has(aud)) return null;
    if (String(data.email_verified) !== "true") return null;
    if (!data.email) return null;
    const exp = Number(data.exp || 0);
    if (!exp || exp * 1000 < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

async function upsertGoogleUser(info: GoogleTokenInfo) {
  const email = String(info.email || "").trim().toLowerCase();
  const picture = typeof info.picture === "string" ? info.picture : null;
  const cleanPicture = picture && !isDefaultAvatar(picture) ? picture : null;

  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    let baseName = (info.name || email.split("@")[0] || "user").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 20) || "user";
    let username = baseName;
    let suffix = 1;
    while (await prisma.user.findUnique({ where: { username } })) {
      username = `${baseName}${suffix++}`;
    }
    const code = baseName.toLowerCase() + Math.random().toString(36).slice(2, 6);
    user = await prisma.user.create({
      data: {
        email,
        username,
        password: "",
        provider: "google",
        referralCode: code,
        avatar: cleanPicture,
        emailVerified: new Date(),
      },
    });
    await prisma.userPoints.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id, points: 0, level: 1 } }).catch(() => {});
  } else if (!user.avatar && cleanPicture) {
    user = await prisma.user.update({ where: { id: user.id }, data: { avatar: cleanPicture } });
  } else if (!user.emailVerified) {
    user = await prisma.user.update({ where: { id: user.id }, data: { emailVerified: user.createdAt ?? new Date() } });
  }
  return user;
}

export async function POST(req: NextRequest) {
  if (!SESSION_SECRET) {
    return NextResponse.json({ ok: false, error: "Auth is not configured." }, { status: 503 });
  }

  let body: { idToken?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const idToken = typeof body?.idToken === "string" ? body.idToken.trim() : "";
  if (!idToken) {
    return NextResponse.json({ ok: false, error: "Missing Google sign-in token." }, { status: 400 });
  }

  const info = await verifyGoogleIdToken(idToken);
  if (!info) {
    return NextResponse.json({ ok: false, error: "Google sign-in could not be verified. Please try again." }, { status: 401 });
  }

  const user = await upsertGoogleUser(info);
  const now = Math.floor(Date.now() / 1000);
  const name = cookieNameFor(req);

  const token = await encode({
    token: {
      sub: user.id,
      dbId: user.id,
      email: user.email,
      name: user.username,
      tokenVersion: user.tokenVersion ?? 0,
      role: user.role,
      mfaEnabled: user.mfaEnabled ?? false,
      iat: now,
      exp: now + SESSION_MAX_AGE,
    },
    secret: SESSION_SECRET,
    salt: name,
  });

  const cookie = `${name}=${token}`;
  const isSecure = req.nextUrl.protocol === "https:";

  const response = NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      avatar: user.avatar ?? null,
    },
    cookie,
  });

  response.cookies.set({
    name,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: isSecure,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });

  return response;
}

