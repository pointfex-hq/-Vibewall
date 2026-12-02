import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { handle } from "../server/api.mjs";
import { db } from "../server/core.mjs";
import test from "node:test";
test(
  "all backend contracts against a fresh disposable PostgreSQL database",
  { skip: !process.env.VIBEWALL_TEST_DATABASE_URL },
  async (t) => {
    Object.assign(process.env, {
      DATABASE_URL: process.env.VIBEWALL_TEST_DATABASE_URL,
      APP_ORIGIN: "http://localhost:3000",
      SCREEN_TOKEN_PEPPER: "testing",
      NEXT_PUBLIC_SUPABASE_URL: "https://auth.test",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
      CLOUDINARY_API_KEY: "test",
      CLOUDINARY_API_SECRET: "test",
      CLOUDINARY_UPLOAD_PRESET: "signed",
      NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "test",
    });
    try {
      const sql = db();
      await sql.unsafe(
        "create schema auth;create table auth.users(id uuid primary key);create schema realtime;create function realtime.send(jsonb,text,text,boolean) returns void language sql as 'select';",
      );
      for (const file of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort()) {
        await sql.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
      }
      const ids = Array.from({ length: 4 }, () => randomUUID());
      for (const id of ids) await sql`insert into auth.users values(${id})`;
      let waitForCloudinary;
      global.fetch = async (url, opt) => {
        if (url.startsWith("https://api.cloudinary.com")) {
          if (url.endsWith("/destroy")) return Response.json({ result: "ok" });
          if (waitForCloudinary) await waitForCloudinary();
          const public_id = decodeURIComponent(url.split("/").pop());
          return Response.json({
            public_id,
            secure_url: "https://image.test/" + public_id,
            bytes: 123,
            format: "jpg",
          });
        }
        const id = opt.headers.authorization;
        if (id === ids[3]) {
          return Response.json({
            id,
            email: "student@univ.edu",
            user_metadata: { full_name: "Email Student" },
            identities: [{ provider: "email", id }],
          });
        }
        return Response.json({
          id,
          identities: [
            { provider: "google", identity_data: { sub: id, name: "User" } },
          ],
        });
      };
      async function api(method, path, body, user = ids[0], status = 200) {
        const req = new Request("http://localhost/api/" + path, {
          method,
          headers: user ? { authorization: user } : {},
          body: body ? JSON.stringify(body) : undefined,
        });
        const res = await handle(req, {
          params: Promise.resolve({ path: new URL(req.url).pathname.slice("/api/".length).split("/") }),
        });
        const result = await res.json();
        assert.equal(
          res.status,
          status,
          method + " " + path + " " + JSON.stringify(result),
        );
        if (path === "cloudinary/sign")
          result.params = JSON.parse(
            res.headers.get("X-VibeWall-Upload-Params"),
          );
        return result;
      }
      const { room, screen_url } = await api("POST", "rooms", {
        title: "Test",
      });
      const base = "rooms/" + room.code;
      await t.test("public discovery searches active room names and codes", async () => {
        const create = async (title) => (await api("POST", "rooms", { title })).room;
        const campus = await create("University FEST 2026");
        const art = await create("Little Art Festival");
        const closed = await create("Closed Festival");
        const expired = await create("Expired Festival");
        await api("PATCH", "rooms/" + closed.code, { status: "closed" });
        await sql`update wall.rooms set expires_at=now() where id=${expired.id}`;
        const discover = async (q) => {
          const query = q === undefined ? "" : "?" + new URLSearchParams({ q });
          return (await api("GET", "rooms" + query, null, null)).rooms;
        };
        const codes = (matches) => matches.map(({ code }) => code).sort();
        assert.deepEqual(codes(await discover()), [room.code, campus.code, art.code].sort());
        assert.deepEqual(codes(await discover("  fEsT  ")), [campus.code, art.code].sort());
        assert.equal((await discover(campus.code.toLowerCase()))[0].id, campus.id);
        assert.deepEqual(await discover("no such event"), []);
        assert.deepEqual(await discover("%_"), []);
        assert.deepEqual(Object.keys((await discover("Little Art Festival"))[0]).sort(),
          ["code", "expires_at", "id", "status", "theme", "title"]);
      });
      await api("GET", base, null, null);
      await api("GET", base + "/feed", null, ids[1], 403);
      for (const id of ids.slice(1)) await api("POST", base + "/join", {}, id);
      const profileVersion = async () => (await sql`select xmin::text as version from wall.users where id=${ids[0]}`)[0].version;
      const beforeReads = await profileVersion();
      await api("GET", base);
      await api("GET", base + "/feed");
      assert.equal(await profileVersion(), beforeReads);
      const { note } = await api("POST", base + "/notes", { body: "hello" });
      await api("POST", base + "/notes", { body: "again" }, ids[0], 429);
      const target = { target_type: "note", target_id: note.id };
      await api("POST", "likes/toggle", target);
      await api("POST", "moderation", {
        room_id: room.id,
        ...target,
        action: "pin",
      });
      assert.equal((await api("GET", base + "/feed")).pinned_notes.length, 1);
      for (const id of ids.slice(1)) await api("POST", "reports", target, id);
      assert.equal((await api("GET", base + "/feed")).pinned_notes.length, 0);
      await api("POST", "moderation", {
        room_id: room.id,
        ...target,
        action: "restore",
      });
      const { poll } = await api("POST", base + "/polls", {
        question: "?",
        options: ["a", "b"],
      });
      await api("POST", "polls/" + poll.id + "/vote", {
        option_id: poll.options[0].id,
      });
      await api(
        "POST",
        "polls/" + poll.id + "/vote",
        { option_id: poll.options[1].id },
        ids[0],
        409,
      );
      const { story } = await api("POST", base + "/stories", {
        prompt: "Photo",
      });
      async function media() {
        const { params } = await api("POST", "cloudinary/sign", {
          folder: "vibewall",
        });
        const id = "vibewall/" + params.public_id;
        return {
          image_url: "https://image.test/" + id,
          cloudinary_public_id: id,
        };
      }
      // Saturate all three connections if verification ever moves back into a transaction.
      const pendingAssets = await Promise.all(ids.slice(1).map(async user => {
        const { params } = await api("POST", "cloudinary/sign", { folder: "vibewall" }, user);
        const id = "vibewall/" + params.public_id;
        return { cloudinary_public_id: id, image_url: "https://image.test/" + id };
      }));
      let release;
      const delayed = new Promise(resolve => { release = resolve; });
      let entered = 0;
      waitForCloudinary = () => { entered++; return delayed; };
      const uploads = pendingAssets.map((asset, i) => api("POST", base + "/posts", asset, ids[i + 1]));
      const deadline = Date.now() + 3000;
      try {
        while (entered < 3 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(entered, 3, "all three verifications overlap");
        await Promise.race([
          api("GET", base),
          new Promise((_, reject) => setTimeout(() => reject(Error("preview blocked by uploads")), 1500).unref()),
        ]);
      } finally {
        release();
        await Promise.all(uploads);
        waitForCloudinary = undefined;
      }
      const { post } = await api("POST", base + "/posts", await media());
      // Cross-room moderation IDOR check: Room B's owner cannot moderate Room A's post
      const roomB = (await api("POST", "rooms", { title: "Other Room B" }, ids[1])).room;
      await api(
        "POST",
        "moderation",
        { room_id: roomB.id, target_type: "post", target_id: post.id, action: "delete" },
        ids[1],
        403,
      );
      const { entry } = await api(
        "POST",
        "stories/" + story.id + "/entries",
        await media(),
      );
      assert.equal(entry.sequence_order, 1);
      await api("POST", "moderation", {
        room_id: room.id,
        target_type: "post",
        target_id: post.id,
        action: "delete",
      });
      await api("GET", new URL(screen_url).pathname.slice(1), null, null);
      for (const theme of [
        "minimal-paper",
        "campus-sunset",
        "emerald-fest",
        "shanta-after-dark",
        "rustic-carnival",
        "midnight-neon",
      ]) {
        const res = await api("PATCH", base, { theme });
        assert.equal(res.room.theme, theme);
      }
      await api("PATCH", base, {
        theme: "minimal-paper",
        rotate_screen_token: true,
      });
      await api("GET", new URL(screen_url).pathname.slice(1), null, null, 404);
      await api("PATCH", base, { status: "closed" });
      await api("POST", base + "/notes", { body: "closed" }, ids[1], 409);

      await t.test("creator my-rooms, close poll, and super-admin RBAC", async () => {
        process.env.ADMIN_USER_IDS = ids[0];
        const mine = await api("GET", "my-rooms", null, ids[0]);
        assert.ok(mine.rooms.some((r) => r.code === room.code));
        assert.ok(!mine.rooms.some((r) => r.code === roomB.code));
        const otherMine = await api("GET", "my-rooms", null, ids[2]);
        assert.equal(otherMine.rooms.length, 0);

        const openRoom = (await api("POST", "rooms", { title: "Poll & Admin Check", expires_in_hours: 6 }, ids[0])).room;
        const createdPoll = (await api("POST", `rooms/${openRoom.code}/polls`, { question: "Winner?", options: ["A", "B"] }, ids[0])).poll;
        const closedPoll = (await api("POST", `polls/${createdPoll.id}/close`, {}, ids[0])).poll;
        assert.equal(closedPoll.is_open, false);
        await api("POST", `polls/${createdPoll.id}/vote`, { option_id: createdPoll.options[0].id }, ids[0], 409);

        // Non-admin user must receive 403 FORBIDDEN on all admin routes
        await api("GET", "admin/overview", null, ids[1], 403);
        await api("PATCH", `admin/rooms/${openRoom.code}`, { extend_hours: 6 }, ids[1], 403);
        await api("DELETE", `admin/rooms/${openRoom.code}`, null, ids[1], 403);

        // Authorized super-admin gets full telemetry and room controls
        const overview = await api("GET", "admin/overview", null, ids[0]);
        assert.equal(overview.is_admin, true);
        assert.ok(overview.stats.total_rooms >= 2);
        const extended = await api("PATCH", `admin/rooms/${openRoom.code}`, { extend_hours: 6, status: "open" }, ids[0]);
        assert.equal(extended.room.status, "open");
        const deleted = await api("DELETE", `admin/rooms/${openRoom.code}`, null, ids[0]);
        assert.equal(deleted.deleted, true);
        await api("GET", `rooms/${openRoom.code}`, null, ids[0], 404);
      });

      await t.test("production health, dynamic origin, and cookie admin auth", async () => {
        const health = await api("GET", "health", null, null);
        assert.equal(health.ok, true);
        assert.equal(health.db, "connected");

        const anonSession = await api("GET", "admin/session", null, null);
        assert.equal(anonSession.is_admin, false);

        // Dynamic origin fallback when APP_ORIGIN is omitted (e.g. Vercel previews)
        const prevOrigin = process.env.APP_ORIGIN;
        delete process.env.APP_ORIGIN;
        const previewReq = new Request("https://preview.vibewall.vercel.app/api/rooms", {
          method: "POST",
          headers: { authorization: ids[0] },
          body: JSON.stringify({ title: "Preview Origin Room", expires_in_hours: 6 }),
        });
        const previewRes = await handle(previewReq, { params: Promise.resolve({ path: ["rooms"] }) });
        assert.equal(previewRes.status, 200);
        const previewJson = await previewRes.json();
        assert.ok(previewJson.qr_url.startsWith("https://preview.vibewall.vercel.app/r/"));
        process.env.APP_ORIGIN = prevOrigin;

        // Cookie admin login, moderation with null actor_user_id, and logout
        process.env.ADMIN_LOGIN_EMAIL = "admin@gmail.com";
        process.env.ADMIN_LOGIN_PASSWORD = "test-admin-password";
        await api("POST", "admin/login", { email: "admin@gmail.com", password: "wrong" }, null, 401);

        // Malformed % cookie must not crash parseCookies / adminSession / discover
        const malformedCookieRes = await handle(
          new Request("http://localhost/api/admin/session", {
            method: "GET",
            headers: { cookie: "bad=%E0%A4%A; other=100%" },
          }),
          { params: Promise.resolve({ path: ["admin", "session"] }) },
        );
        assert.equal(malformedCookieRes.status, 200);
        assert.equal((await malformedCookieRes.json()).is_admin, false);

        const loginRes = await handle(
          new Request("http://localhost/api/admin/login", {
            method: "POST",
            body: JSON.stringify({ email: "admin@gmail.com", password: "test-admin-password" }),
          }),
          { params: Promise.resolve({ path: ["admin", "login"] }) },
        );
        assert.equal(loginRes.status, 200);
        const setCookie = loginRes.headers.get("set-cookie") || "";
        assert.ok(setCookie.includes("vw_admin_session="));
        assert.ok(setCookie.includes("HttpOnly"));
        const cookieHeader = setCookie.split(";")[0];

        const cookieSessionRes = await handle(
          new Request("http://localhost/api/admin/session", {
            method: "GET",
            headers: { cookie: cookieHeader },
          }),
          { params: Promise.resolve({ path: ["admin", "session"] }) },
        );
        const cookieSession = await cookieSessionRes.json();
        assert.equal(cookieSession.is_admin, true);
        assert.equal(cookieSession.via, "cookie");

        // Dual-auth: non-admin OAuth Authorization + valid vw_admin_session cookie grants admin
        const dualAuthRes = await handle(
          new Request("http://localhost/api/admin/overview", {
            method: "GET",
            headers: { authorization: ids[1], cookie: cookieHeader },
          }),
          { params: Promise.resolve({ path: ["admin", "overview"] }) },
        );
        assert.equal(dualAuthRes.status, 200);

        // Admin cookie can read any room feed (for Open Wall) and moderate without a Supabase UUID row
        const adminRoom = previewJson.room;
        const adminFeedRes = await handle(
          new Request(`http://localhost/api/rooms/${adminRoom.code}/feed`, {
            method: "GET",
            headers: { cookie: cookieHeader },
          }),
          { params: Promise.resolve({ path: ["rooms", adminRoom.code, "feed"] }) },
        );
        assert.equal(adminFeedRes.status, 200);

        // Non-owner cannot close polls
        const adminPoll = (await api("POST", `rooms/${adminRoom.code}/polls`, { question: "Q?", options: ["1", "2"] }, ids[0])).poll;
        await api("POST", `polls/${adminPoll.id}/close`, {}, ids[1], 403);

        // adminModerate rejects story_entry cleanly (400) and rejects deleted item restore (404)
        const badTypeRes = await handle(
          new Request("http://localhost/api/admin/moderation", {
            method: "POST",
            headers: { cookie: cookieHeader },
            body: JSON.stringify({ target_type: "story_entry", target_id: flaggedNoteIdPlaceholder(), action: "hide" }),
          }),
          { params: Promise.resolve({ path: ["admin", "moderation"] }) },
        );
        function flaggedNoteIdPlaceholder() { return adminRoom.id; }
        assert.equal(badTypeRes.status, 400);

        const { note: flaggedNote } = await api("POST", `rooms/${adminRoom.code}/notes`, { body: "Check admin cookie moderation" }, ids[0]);
        const modRes = await handle(
          new Request("http://localhost/api/admin/moderation", {
            method: "POST",
            headers: { cookie: cookieHeader },
            body: JSON.stringify({ target_type: "note", target_id: flaggedNote.id, action: "hide" }),
          }),
          { params: Promise.resolve({ path: ["admin", "moderation"] }) },
        );
        assert.equal(modRes.status, 200);
        const [modLog] = await sql`select actor_user_id, actor_label, action from wall.moderation_actions where target_id = ${flaggedNote.id}`;
        assert.equal(modLog.actor_user_id, null);
        assert.equal(modLog.actor_label, "admin@gmail.com");

        // Deleting a note via adminModerate cannot be resurrected with restore (404)
        const delModRes = await handle(
          new Request("http://localhost/api/admin/moderation", {
            method: "POST",
            headers: { cookie: cookieHeader },
            body: JSON.stringify({ target_type: "note", target_id: flaggedNote.id, action: "delete" }),
          }),
          { params: Promise.resolve({ path: ["admin", "moderation"] }) },
        );
        assert.equal(delModRes.status, 200);
        const resurrectRes = await handle(
          new Request("http://localhost/api/admin/moderation", {
            method: "POST",
            headers: { cookie: cookieHeader },
            body: JSON.stringify({ target_type: "note", target_id: flaggedNote.id, action: "restore" }),
          }),
          { params: Promise.resolve({ path: ["admin", "moderation"] }) },
        );
        assert.equal(resurrectRes.status, 404);

        // Per-email brute-force throttle even with rotating leftmost X-Forwarded-For IP
        for (let attempt = 0; attempt < 10; attempt++) {
          const r = await handle(
            new Request("http://localhost/api/admin/login", {
              method: "POST",
              headers: { "x-forwarded-for": `198.51.100.${attempt}, 10.0.0.1` },
              body: JSON.stringify({ email: "admin@gmail.com", password: "wrong-" + attempt }),
            }),
            { params: Promise.resolve({ path: ["admin", "login"] }) },
          );
          assert.equal(r.status, 401);
        }
        const throttledRes = await handle(
          new Request("http://localhost/api/admin/login", {
            method: "POST",
            headers: { "x-forwarded-for": "203.0.113.99, 10.0.0.1" },
            body: JSON.stringify({ email: "admin@gmail.com", password: "wrong-final" }),
          }),
          { params: Promise.resolve({ path: ["admin", "login"] }) },
        );
        assert.equal(throttledRes.status, 429);

        const logoutRes = await handle(
          new Request("http://localhost/api/admin/logout", { method: "POST", body: "{}" }),
          { params: Promise.resolve({ path: ["admin", "logout"] }) },
        );
        assert.equal(logoutRes.status, 200);
        assert.ok((logoutRes.headers.get("set-cookie") || "").includes("Max-Age=0"));
      });

      await t.test("email/password authenticated Supabase users can create rooms and post", async () => {
        const { room: emailRoom } = await api("POST", "rooms", { title: "Email User Fest" }, ids[3]);
        const { note: emailNote } = await api("POST", `rooms/${emailRoom.code}/notes`, { body: "Hello from email user" }, ids[3]);
        assert.equal(emailNote.author_name, "Email Student");
        const [dbUser] = await sql`select oauth_provider, display_name, email from wall.users where id = ${ids[3]}`;
        assert.equal(dbUser.oauth_provider, "email");
        assert.equal(dbUser.display_name, "Email Student");
        assert.equal(dbUser.email, "student@univ.edu");
      });
    } finally {
      await db().end();
    }
  },
);
