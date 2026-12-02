import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import postgres from "postgres";

let pool;
export function db() {
  if (!process.env.DATABASE_URL) throw Error("Missing database configuration");
  return (pool ??= postgres(process.env.DATABASE_URL, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
  }));
}
export function fail(status, message, code = "VALIDATION_ERROR") {
  throw Object.assign(new Error(message), { status, code });
}
export function string(value, max) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    Array.from(value.trim()).length > max
  )
    fail(400, "Invalid text value");
  return value.trim();
}
export function uuid(value) {
  if (
    typeof value !== "string" ||
    !/^([0-9a-f]{8}-)([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
  )
    fail(400, "Invalid identifier");
  return value;
}
export const deny = (msg = "Room access required") => fail(403, msg, "FORBIDDEN");
export const limited = () => fail(429, "Action limit reached", "RATE_LIMITED");
export const code = () =>
  Array.from(
    { length: 6 },
    () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[randomInt(36)],
  ).join("");
export const token = () => randomBytes(32).toString("base64url");
export const hash = (t) => {
  const pepper = process.env.SCREEN_TOKEN_PEPPER;
  if (!pepper) fail(500, "Missing server token configuration", "INTERNAL_ERROR");
  return createHmac("sha256", pepper).update(t).digest("hex");
};
export function roomDTO({ id, code, title, theme, status, expires_at }) {
  return {
    id,
    code,
    title,
    theme,
    status: new Date(expires_at) <= new Date() ? "expired" : status,
    expires_at,
  };
}

export const ADMIN_SESSION_COOKIE = "vw_admin_session";
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function adminSessionSecret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.SCREEN_TOKEN_PEPPER || "";
}

function safeEqualText(a, b) {
  const ha = createHash("sha256").update(String(a)).digest();
  const hb = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export function hasConfiguredAdmins() {
  return Boolean(
    (process.env.ADMIN_USER_IDS || "").trim() ||
      (process.env.ADMIN_EMAILS || "").trim() ||
      ((process.env.ADMIN_LOGIN_EMAIL || "").trim() &&
        (process.env.ADMIN_LOGIN_PASSWORD || "").trim()),
  );
}

export function isAdminActor(actor) {
  if (!actor) return false;
  if (actor.isAdminCookie === true) return true;
  const adminIds = (process.env.ADMIN_USER_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (actor.id && adminIds.includes(actor.id)) return true;
  // Never match ADMIN_LOGIN_EMAIL (password-cookie credential) or unverified / self-registered
  // email-provider accounts against ADMIN_EMAILS to prevent auto-confirm privilege escalation.
  if (!actor.emailVerified || actor.provider !== "google") return false;
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const email = actor.email ? String(actor.email).trim().toLowerCase() : "";
  return Boolean(email && adminEmails.includes(email));
}

export function verifyAdminCredentials(email, password) {
  const expectedEmail = (process.env.ADMIN_LOGIN_EMAIL || "").trim().toLowerCase();
  const expectedPassword = process.env.ADMIN_LOGIN_PASSWORD || "";
  if (!expectedEmail || !expectedPassword) {
    fail(503, "Admin login credentials are not configured on the server", "SERVICE_UNAVAILABLE");
  }
  if (typeof email !== "string" || typeof password !== "string") return null;
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return null;
  const emailOk = safeEqualText(normalizedEmail, expectedEmail);
  const passwordOk = safeEqualText(password, expectedPassword);
  return emailOk && passwordOk ? expectedEmail : null;
}

export function createAdminSessionToken(email) {
  const secret = adminSessionSecret();
  if (!secret) {
    fail(500, "Admin session signing secret missing", "INTERNAL_ERROR");
  }
  const exp = Date.now() + ADMIN_SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ email, exp }), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update("vw-admin-v1:" + payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function parseCookies(req) {
  const raw = req.headers.get("cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function verifyAdminSessionCookie(req) {
  const secret = adminSessionSecret();
  const expectedEmail = (process.env.ADMIN_LOGIN_EMAIL || "").trim().toLowerCase();
  if (!secret || !expectedEmail) return null;
  const tokenValue = parseCookies(req)[ADMIN_SESSION_COOKIE];
  if (!tokenValue || typeof tokenValue !== "string") return null;
  const parts = tokenValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [payload, sig] = parts;
  const expectedSig = createHmac("sha256", secret).update("vw-admin-v1:" + payload).digest("base64url");
  if (!safeEqualText(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      !parsed?.email ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now() ||
      !safeEqualText(String(parsed.email).toLowerCase(), expectedEmail)
    ) {
      return null;
    }
    return {
      id: null,
      sub: null,
      name: "Super Admin",
      avatar: null,
      email: expectedEmail,
      adminEmail: expectedEmail,
      isAdminCookie: true,
    };
  } catch {
    return null;
  }
}

const rateLimitBuckets = new Map();
const MAX_THROTTLE_KEYS = 500;
export function checkRateLimit(req, email = "", { scope = "default", limit = 10, windowMs = 60_000 } = {}) {
  const xffParts = (req.headers.get("x-forwarded-for") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const ip =
    (req.headers.get("x-vercel-forwarded-for") || "").split(",").pop()?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-real-ip") ||
    xffParts[xffParts.length - 1] ||
    "local";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const keys = [`${scope}:ip:${ip}`, ...(normalizedEmail ? [`${scope}:email:${normalizedEmail}`] : [])];
  const now = Date.now();
  if (rateLimitBuckets.size >= MAX_THROTTLE_KEYS) {
    for (const [k, list] of rateLimitBuckets.entries()) {
      const alive = list.filter((t) => now - t < windowMs);
      if (alive.length) rateLimitBuckets.set(k, alive);
      else rateLimitBuckets.delete(k);
    }
    while (rateLimitBuckets.size >= MAX_THROTTLE_KEYS) {
      const oldestKey = rateLimitBuckets.keys().next().value;
      if (!oldestKey) break;
      rateLimitBuckets.delete(oldestKey);
    }
  }
  for (const k of keys) {
    const recent = (rateLimitBuckets.get(k) || []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) limited();
  }
  return {
    recordFailure() {
      for (const k of keys) {
        const recent = (rateLimitBuckets.get(k) || []).filter((t) => now - t < windowMs);
        recent.push(now);
        rateLimitBuckets.set(k, recent);
      }
    },
    clear() {
      for (const k of keys) rateLimitBuckets.delete(k);
    },
  };
}

export function checkAdminLoginThrottle(req, email = "") {
  return checkRateLimit(req, email, { scope: "admin_login", limit: 10, windowMs: 60_000 });
}

export function checkSignupThrottle(req, email = "") {
  return checkRateLimit(req, email, { scope: "auth_signup", limit: 10, windowMs: 60_000 });
}

export function adminCookieHeader(tokenValue, maxAgeSeconds, req) {
  const reqUrl = typeof req === "string" ? req : req?.url || "";
  const forwardedProto =
    typeof req === "object" && req?.headers?.get
      ? req.headers.get("x-forwarded-proto")
      : "";
  const isHttps =
    process.env.VERCEL === "1" ||
    String(reqUrl).startsWith("https://") ||
    forwardedProto === "https";
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(tokenValue)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export const themes = [
  "midnight-neon",
  "minimal-paper",
  "campus-sunset",
  "emerald-fest",
  "shanta-after-dark",
  "rustic-carnival",
];
export async function identity(req) {
  const cookieAdmin = verifyAdminSessionCookie(req);
  const authorization = req.headers.get("authorization");
  if (!authorization) {
    return cookieAdmin;
  }
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supaUrl || !supaKey) {
    fail(500, "Supabase authentication is not configured", "INTERNAL_ERROR");
  }
  const res = await fetch(
    supaUrl + "/auth/v1/user",
    {
      headers: {
        authorization,
        apikey: supaKey,
      },
      cache: "no-store",
    },
  );
  if (!res.ok) {
    if ([401, 403].includes(res.status))
      fail(401, "Account sign-in required", "UNAUTHORIZED");
    throw Error("Auth unavailable");
  }
  const user = await res.json();
  const google = user.identities?.find((i) => i.provider === "google");
  const primaryIdentity =
    google ||
    user.identities?.find((i) => i.provider === "email") ||
    user.identities?.[0];
  const profile = primaryIdentity?.identity_data;
  const meta = user.user_metadata || {};
  const subject =
    profile?.sub ||
    primaryIdentity?.id ||
    (user.email ? `email:${user.id}` : null);
  if (!user.id || !subject) fail(401, "Account sign-in required", "UNAUTHORIZED");
  const resolvedName =
    [profile?.full_name, profile?.name, meta.full_name, meta.name]
      .find((v) => typeof v === "string" && v.trim())
      ?.trim() || (user.email ? user.email.split("@")[0] : "Participant");
  const emailVerified = Boolean(
    (google && profile?.email_verified !== false) ||
      (user.email_confirmed_at && primaryIdentity?.provider !== "email") ||
      profile?.email_verified === true,
  );
  return {
    id: user.id,
    sub: subject,
    provider: google ? "google" : primaryIdentity?.provider || "email",
    name: resolvedName,
    avatar: profile?.avatar_url || meta.avatar_url || null,
    email: user.email || null,
    emailVerified,
    isAdminCookie: Boolean(cookieAdmin),
    adminEmail: cookieAdmin?.email || null,
  };
}
export async function emit(sql, room, event, payload) {
  await sql`select realtime.send(${sql.json(payload)},${event},${"room:" + room},false)`;
}
export function sign(params) {
  if (!process.env.CLOUDINARY_API_SECRET) {
    fail(500, "Missing media signing configuration", "INTERNAL_ERROR");
  }
  const canonical = Object.keys(params)
    .sort()
    .map((k) => k + "=" + params[k])
    .join("&");
  return createHash("sha256")
    .update(canonical + process.env.CLOUDINARY_API_SECRET)
    .digest("hex");
}
export async function destroyCloudinaryAsset(publicId, { strict = false } = {}) {
  if (!publicId) return;
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  if (!cloud || !apiKey || !process.env.CLOUDINARY_API_SECRET) {
    if (strict) throw Error("Media credentials missing");
    return;
  }
  const params = {
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    invalidate: "true",
  };
  const res = await fetch(
    "https://api.cloudinary.com/v1_1/" + cloud + "/image/destroy",
    {
      method: "POST",
      body: new URLSearchParams({
        ...params,
        signature: sign(params),
        api_key: apiKey,
      }),
    },
  );
  if (!res.ok || !["ok", "not found"].includes((await res.json()).result)) {
    if (strict) throw Error("Media deletion failed");
  }
}
export async function claimAsset(sql, user, id) {
  const [claim] = await sql`update uploads set used=true where public_id=${id} and user_id=${user} and not used returning public_id`;
  if (!claim) deny();
  return id;
}
export async function verifyAsset(user, body) {
  const id = string(body.cloudinary_public_id, 200);
  const [claim] = await db()`select from wall.uploads where public_id=${id} and user_id=${user} and not used`;
  if (!claim) deny();
  const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const auth = Buffer.from(
    process.env.CLOUDINARY_API_KEY + ":" + process.env.CLOUDINARY_API_SECRET,
  ).toString("base64");
  const res = await fetch(
    "https://api.cloudinary.com/v1_1/" +
      cloud +
      "/resources/image/upload/" +
      encodeURIComponent(id),
    { headers: { authorization: "Basic " + auth }, cache: "no-store" },
  );
  if (!res.ok) fail(400, "Uploaded image could not be verified");
  const asset = await res.json();
  if (
    asset.secure_url !== body.image_url ||
    asset.public_id !== id ||
    asset.bytes > 2097152 ||
    !["jpg", "jpeg", "png", "webp"].includes(asset.format)
  )
    fail(400, "Invalid uploaded image");
  return id;
}
