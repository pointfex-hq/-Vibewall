import assert from "node:assert/strict";
import test from "node:test";
import { handle } from "../server/api.mjs";
import { identity, isAdminActor } from "../server/core.mjs";

test("isAdminActor blocks unverified or email-provider Super Admin escalation", () => {
  const prevAdminEmails = process.env.ADMIN_EMAILS;
  const prevLoginEmail = process.env.ADMIN_LOGIN_EMAIL;
  const prevAdminIds = process.env.ADMIN_USER_IDS;

  try {
    process.env.ADMIN_EMAILS = "boss@vibewall.app";
    process.env.ADMIN_LOGIN_EMAIL = "admin@vibewall.app";
    process.env.ADMIN_USER_IDS = "uid-allowlisted";

    assert.equal(
      isAdminActor({ id: "u1", provider: "email", email: "boss@vibewall.app", emailVerified: true }),
      false,
    );
    assert.equal(
      isAdminActor({ id: "u2", provider: "email", email: "admin@vibewall.app", emailVerified: true }),
      false,
    );
    assert.equal(
      isAdminActor({ id: "u3", provider: "google", email: "boss@vibewall.app", emailVerified: false }),
      false,
    );
    assert.equal(
      isAdminActor({ id: "u4", provider: "google", email: "admin@vibewall.app", emailVerified: true }),
      false,
    );
    assert.equal(
      isAdminActor({ id: "u5", provider: "google", email: "boss@vibewall.app", emailVerified: true }),
      true,
    );
    assert.equal(
      isAdminActor({ id: "uid-allowlisted", provider: "email", email: null, emailVerified: false }),
      true,
    );
    assert.equal(
      isAdminActor({ isAdminCookie: true, adminEmail: "admin@vibewall.app" }),
      true,
    );
  } finally {
    process.env.ADMIN_EMAILS = prevAdminEmails;
    process.env.ADMIN_LOGIN_EMAIL = prevLoginEmail;
    process.env.ADMIN_USER_IDS = prevAdminIds;
  }
});

test("identity extracts trimmed email & google identities cleanly and rejects incomplete users", async () => {
  const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevFetch = global.fetch;

  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

    global.fetch = async () =>
      Response.json({
        id: "user-email-1",
        email: "tasnim@univ.edu",
        email_confirmed_at: "2026-12-01T00:00:00Z",
        user_metadata: { full_name: "  Tasnim Rahman  " },
        identities: [{ provider: "email", id: "id-1" }],
      });

    const emailActor = await identity(
      new Request("http://localhost/api/rooms", { headers: { authorization: "Bearer tok" } }),
    );
    assert.equal(emailActor.id, "user-email-1");
    assert.equal(emailActor.provider, "email");
    assert.equal(emailActor.name, "Tasnim Rahman");
    assert.equal(emailActor.emailVerified, false);

    global.fetch = async () => Response.json({ id: "user-no-subj", identities: [] });
    await assert.rejects(
      () => identity(new Request("http://localhost/api/rooms", { headers: { authorization: "Bearer tok" } })),
      (err) => err?.status === 401,
    );
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    global.fetch = prevFetch;
  }
});

test("POST /api/auth/signup validates name, email, and password before touching DB", async () => {
  const badNameRes = await handle(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.10" },
      body: JSON.stringify({ full_name: "   ", email: "user@example.com", password: "password123" }),
    }),
    { params: Promise.resolve({ path: ["auth", "signup"] }) },
  );
  assert.equal(badNameRes.status, 400);

  const badEmailRes = await handle(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.11" },
      body: JSON.stringify({ full_name: "Test User", email: "not-an-email", password: "password123" }),
    }),
    { params: Promise.resolve({ path: ["auth", "signup"] }) },
  );
  assert.equal(badEmailRes.status, 400);

  const badPassRes = await handle(
    new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.12" },
      body: JSON.stringify({ full_name: "Test User", email: "user@example.com", password: "123" }),
    }),
    { params: Promise.resolve({ path: ["auth", "signup"] }) },
  );
  assert.equal(badPassRes.status, 400);
});
