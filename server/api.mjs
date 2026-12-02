import { randomUUID } from "node:crypto";
import {
  db,
  identity,
  deny,
  fail,
  limited,
  code,
  token,
  hash,
  roomDTO,
  string,
  uuid,
  themes,
  emit,
  sign,
  verifyAsset,
  claimAsset,
  isAdminActor,
  verifyAdminCredentials,
  createAdminSessionToken,
  adminCookieHeader,
  checkAdminLoginThrottle,
  checkSignupThrottle,
  destroyCloudinaryAsset,
} from "./core.mjs";
import { feed, items, pollDTO, storyDTO } from "./feed.mjs";

function parsePositiveInt(envVal, fallback) {
  const n = Number.parseInt(String(envVal || ""), 10);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

const routes = [
  ["GET", "health", "health"],
  ["POST", "rooms", "create"],
  ["GET", "rooms", "discover"],
  ["GET", "my-rooms", "myRooms"],
  ["GET", "rooms/:code", "preview"],
  ["PATCH", "rooms/:code", "update"],
  ["POST", "rooms/:code/join", "join"],
  ["GET", "rooms/:code/feed", "feed"],
  ["GET", "screen/:token", "screen"],
  ["POST", "rooms/:code/posts", "post"],
  ["POST", "rooms/:code/notes", "note"],
  ["POST", "rooms/:code/stories", "story"],
  ["POST", "stories/:id/entries", "entry"],
  ["POST", "rooms/:code/polls", "poll"],
  ["POST", "polls/:id/vote", "vote"],
  ["POST", "polls/:id/close", "closePoll"],
  ["POST", "likes/toggle", "like"],
  ["POST", "reports", "report"],
  ["POST", "moderation", "moderate"],
  ["POST", "cloudinary/sign", "sign"],
  ["POST", "auth/signup", "authSignup"],
  ["GET", "admin/session", "adminSession"],
  ["POST", "admin/login", "adminLogin"],
  ["POST", "admin/logout", "adminLogout"],
  ["GET", "admin/overview", "adminOverview"],
  ["PATCH", "admin/rooms/:code", "adminUpdateRoom"],
  ["DELETE", "admin/rooms/:code", "adminDeleteRoom"],
  ["POST", "admin/moderation", "adminModerate"],
];
export function match(method, path) {
  const parts = path.split("/");
  for (const [verb, pattern, action] of routes) {
    const segments = pattern.split("/");
    if (
      verb === method &&
      segments.length === parts.length &&
      segments.every((s, i) => s.startsWith(":") || s === parts[i])
    ) {
      const paramIdx = segments.findIndex((s) => s.startsWith(":"));
      return {
        action,
        key: paramIdx >= 0 ? parts[paramIdx] : parts[1],
        readOnly: verb === "GET",
      };
    }
  }
  fail(404, "Unknown API route");
}
const targetTables = {
  post: "posts",
  note: "notes",
  story_entry: "story_entries",
};
const adminActions = new Set([
  "adminOverview",
  "adminUpdateRoom",
  "adminDeleteRoom",
  "adminModerate",
]);
const publicActions = new Set([
  "discover",
  "preview",
  "screen",
  "health",
  "adminSession",
]);

async function run(sql, route, b, actor, url, headers, verifiedAsset) {
  const { action, key } = route;
  const uid = actor?.id ?? null;
  const origin = process.env.APP_ORIGIN || url.origin;
  if (action === "health") {
    await sql`select 1`;
    const checks = {
      database: true,
      supabase: Boolean(
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      ),
      screen_pepper: Boolean(process.env.SCREEN_TOKEN_PEPPER),
      cloudinary: Boolean(
        process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME &&
          process.env.CLOUDINARY_API_KEY &&
          process.env.CLOUDINARY_API_SECRET,
      ),
    };
    const ok = Object.values(checks).every(Boolean);
    return { ok, mode: "postgres", db: "connected", checks };
  }
  if (action === "adminSession") {
    return {
      is_admin: isAdminActor(actor),
      email: isAdminActor(actor) ? actor?.email || null : null,
      via: isAdminActor(actor) ? (actor?.isAdminCookie ? "cookie" : "oauth") : null,
    };
  }
  if (adminActions.has(action) || (action === "feed" && isAdminActor(actor))) {
    if (!actor) fail(401, "Super Admin authentication required", "UNAUTHORIZED");
  } else if (!uid && !publicActions.has(action)) {
    fail(401, "Account sign-in required", "UNAUTHORIZED");
  }
  await sql`set local search_path = wall,public`;
  if (actor && uid && !route.readOnly)
    await sql`insert into users(id,oauth_provider,provider_subject,display_name,avatar_url,email) values(${uid},${actor.provider || "google"},${actor.sub},${actor.name},${actor.avatar},${actor.email}) on conflict(id) do update set oauth_provider=excluded.oauth_provider,display_name=excluded.display_name,avatar_url=excluded.avatar_url,email=excluded.email where (users.oauth_provider,users.display_name,users.avatar_url,users.email) is distinct from (excluded.oauth_provider,excluded.display_name,excluded.avatar_url,excluded.email)`;
  if (action === "discover") {
    const query = (url.searchParams.get("q") || "").trim();
    const rooms = await sql`
      select id, code, title, theme, status, expires_at
      from rooms
      where status = 'open' and expires_at > now()
        and (strpos(lower(title), lower(${query}::text)) > 0
             or strpos(lower(code), lower(${query}::text)) > 0)
      order by (code = upper(${query}::text)) desc, title, code
    `;
    return { rooms: rooms.map(roomDTO) };
  }
  if (action === "myRooms") {
    const rows = await sql`
      select id, code, title, theme, status, expires_at, created_at
      from rooms
      where owner_user_id = ${uid}
      order by created_at desc
    `;
    return { rooms: rows.map((r) => ({ ...roomDTO(r), created_at: r.created_at })) };
  }
  if (action === "adminOverview") {
    if (!isAdminActor(actor)) deny("Super Admin access required");
    const [stats] = await sql`
      select
        (select count(*)::int from users) as total_users,
        (select count(*)::int from rooms) as total_rooms,
        (select count(*)::int from rooms where status = 'open' and expires_at > now()) as open_rooms,
        (select count(*)::int from rooms where status <> 'open' or expires_at <= now()) as expired_or_closed_rooms,
        (select count(*)::int from posts where visibility <> 'deleted') as total_posts,
        (select count(*)::int from notes where moderation_status <> 'deleted') as total_notes,
        (
          (select count(*)::int from posts where visibility = 'hidden' or (visibility = 'approved' and report_count > 0)) +
          (select count(*)::int from notes where moderation_status = 'hidden' or (moderation_status = 'approved' and report_count > 0))
        ) as flagged_items
    `;
    const users = await sql`
      select u.id, u.display_name, u.email, u.avatar_url, u.oauth_provider, u.created_at,
        (select count(*)::int from rooms r where r.owner_user_id = u.id) as rooms_count
      from users u
      order by u.created_at desc
      limit 200
    `;
    const roomRows = await sql`
      select r.*, u.display_name as owner_name, u.email as owner_email,
        (select count(*)::int from posts p where p.room_id = r.id and p.visibility <> 'deleted') as posts_count,
        (select count(*)::int from notes n where n.room_id = r.id and n.moderation_status <> 'deleted') as notes_count,
        (
          (select count(*)::int from posts p where p.room_id = r.id and p.visibility <> 'deleted' and p.report_count > 0) +
          (select count(*)::int from notes n where n.room_id = r.id and n.moderation_status <> 'deleted' and n.report_count > 0)
        ) as reports_count
      from rooms r
      join users u on u.id = r.owner_user_id
      order by r.created_at desc
      limit 200
    `;
    const flaggedPosts = await sql`
      select 'post' as target_type, p.id as target_id, p.room_id, r.code as room_code, r.title as room_title,
        u.display_name as author_name, 'Photo submission' as preview, p.image_url,
        p.visibility as status, p.report_count, p.created_at
      from posts p
      join rooms r on r.id = p.room_id
      join users u on u.id = p.author_user_id
      where p.visibility <> 'deleted' and (p.visibility = 'hidden' or p.report_count > 0)
      order by p.report_count desc, p.created_at desc
      limit 100
    `;
    const flaggedNotes = await sql`
      select 'note' as target_type, n.id as target_id, n.room_id, r.code as room_code, r.title as room_title,
        u.display_name as author_name, n.body as preview, null::text as image_url,
        n.moderation_status as status, n.report_count, n.created_at
      from notes n
      join rooms r on r.id = n.room_id
      join users u on u.id = n.author_user_id
      where n.moderation_status <> 'deleted' and (n.moderation_status = 'hidden' or n.report_count > 0)
      order by n.report_count desc, n.created_at desc
      limit 100
    `;
    return {
      is_admin: true,
      stats,
      users,
      rooms: roomRows.map((r) => ({
        ...roomDTO(r),
        created_at: r.created_at,
        owner_user_id: r.owner_user_id,
        owner_name: r.owner_name,
        owner_email: r.owner_email,
        posts_count: r.posts_count,
        notes_count: r.notes_count,
        reports_count: r.reports_count,
      })),
      flagged: [...flaggedPosts, ...flaggedNotes].sort((a, b) => b.report_count - a.report_count),
    };
  }
  if (action === "adminUpdateRoom") {
    if (!isAdminActor(actor)) deny("Super Admin access required");
    const [targetRoom] = await sql`select * from rooms where code = ${key.toUpperCase()} for update`;
    if (!targetRoom) fail(404, "Room not found");
    const extendHours = b.extend_hours;
    if (
      (b.theme !== undefined && !themes.includes(b.theme)) ||
      (b.status !== undefined && !["open", "closed"].includes(b.status)) ||
      (extendHours !== undefined && (!Number.isInteger(extendHours) || extendHours <= 0 || extendHours > 72))
    ) {
      fail(400, "Invalid admin room update");
    }
    const [updated] = await sql`
      update rooms
      set
        theme = ${b.theme ?? targetRoom.theme},
        status = ${b.status ?? targetRoom.status},
        expires_at = ${
          extendHours
            ? sql`greatest(expires_at, now()) + make_interval(hours => ${extendHours})`
            : targetRoom.expires_at
        }
      where id = ${targetRoom.id}
      returning *
    `;
    if (b.status === "closed") await emit(sql, targetRoom.id, "room_closed", {});
    if (b.theme) await emit(sql, targetRoom.id, "theme_updated", { theme: b.theme });
    return { room: roomDTO(updated) };
  }
  if (action === "adminDeleteRoom") {
    if (!isAdminActor(actor)) deny("Super Admin access required");
    const [targetRoom] = await sql`select id, code from rooms where code = ${key.toUpperCase()}`;
    if (!targetRoom) fail(404, "Room not found");
    const mediaRows = await sql`
      select cloudinary_public_id from posts where room_id = ${targetRoom.id} and cloudinary_public_id <> ''
      union all
      select se.cloudinary_public_id from story_entries se join stories s on s.id = se.story_id where s.room_id = ${targetRoom.id} and se.cloudinary_public_id <> ''
    `;
    await sql`delete from rooms where id = ${targetRoom.id}`;
    return {
      deleted: true,
      code: targetRoom.code,
      _destroyAssets: mediaRows.map((m) => m.cloudinary_public_id),
    };
  }
  if (action === "adminModerate") {
    if (!isAdminActor(actor)) deny("Super Admin access required");
    if (!["post", "note"].includes(b.target_type)) fail(400, "Invalid target type");
    const modTable = targetTables[b.target_type];
    const modField = modTable === "notes" ? "moderation_status" : "visibility";
    const id = uuid(b.target_id);
    const [targetItem] = await sql`select * from ${sql(modTable)} where id = ${id}`;
    if (!targetItem || targetItem[modField] === "deleted") fail(404, "Item not found");
    const state = { hide: "hidden", restore: "approved", delete: "deleted" };
    if (!Object.hasOwn(state, b.action)) fail(400, "Invalid moderation action");
    const assetToDestroy =
      b.action === "delete" && targetItem.cloudinary_public_id
        ? targetItem.cloudinary_public_id
        : null;
    await sql`update ${sql(modTable)} set ${sql(modField)} = ${state[b.action]} where id = ${id}`;
    if (b.action === "restore") {
      await sql`delete from reports where target_type = ${b.target_type} and target_id = ${id}`;
      await sql`update ${sql(modTable)} set report_count = 0 where id = ${id}`;
    }
    if (b.action === "delete" && modTable === "notes") {
      await sql`update notes set body = '', is_pinned = false where id = ${id}`;
    }
    if (b.action === "delete" && modTable !== "notes") {
      await sql`update ${sql(modTable)} set image_url = '', cloudinary_public_id = '' where id = ${id}`;
    }
    const actorLabel = actor?.adminEmail || actor?.email || actor?.name || "Super Admin";
    await sql`insert into moderation_actions(room_id,actor_user_id,actor_label,target_type,target_id,action) values(${targetItem.room_id},${uid},${actorLabel},${b.target_type},${id},${b.action})`;
    await emit(sql, targetItem.room_id, "content_moderated", { target_type: b.target_type, target_id: id, action: b.action });
    return {
      success: true,
      action: b.action,
      ...(assetToDestroy ? { _destroyAssets: [assetToDestroy] } : {}),
    };
  }
  if (action === "create") {
    const title = string(b.title, 200),
      theme = b.theme ?? themes[0],
      hours = b.expires_in_hours ?? 24;
    if (
      !themes.includes(theme) ||
      !Number.isInteger(hours) ||
      hours <= 0 ||
      hours > 24
    )
      fail(400, "Invalid theme or duration");
    const secret = token();
    let room;
    while (!room)
      [room] =
        await sql`insert into rooms(owner_user_id,code,title,theme,screen_token_hash,expires_at) values(${uid},${code()},${title},${theme},${hash(secret)},now()+make_interval(hours=>${hours})) on conflict(code) do nothing returning *`;
    await sql`insert into room_members values(${room.id},${uid},now())`;
    return {
      room: roomDTO(room),
      qr_url: new URL("/r/" + room.code, origin).href,
      screen_url: new URL("/screen/" + secret, origin).href,
    };
  }
  if (action === "sign") {
    if (b.folder !== "vibewall") fail(400, "Invalid folder");
    const [member] =
      await sql`select from room_members m join rooms r on r.id=m.room_id where m.user_id=${uid} and r.status='open' and r.expires_at>now() limit 1`;
    if (!member) deny();
    const public_id = randomUUID(),
      timestamp = Math.floor(Date.now() / 1000);
    const params = {
      folder: "vibewall",
      public_id,
      timestamp,
      overwrite: "false",
      upload_preset: process.env.CLOUDINARY_UPLOAD_PRESET,
    };
    await sql`insert into uploads(public_id,user_id) values(${"vibewall/" + public_id},${uid})`;
    headers.set("X-VibeWall-Upload-Params", JSON.stringify(params));
    return {
      signature: sign(params),
      timestamp,
      cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
    };
  }
  let lookup, target, table, poll, story;
  if (["like", "report", "moderate"].includes(action)) {
    if (
      !Object.hasOwn(targetTables, b.target_type) ||
      (action === "like" && b.target_type === "story_entry")
    )
      fail(400, "Invalid target type");
    table = targetTables[b.target_type];
    const id = uuid(b.target_id);
    [target] =
      table === "story_entries"
        ? await sql`select e.*,s.room_id from story_entries e join stories s on s.id=e.story_id where e.id=${id}`
        : await sql`select * from ${sql(table)} where id=${id}`;
    if (!target) fail(404, "Item not found");
    lookup = sql`id=${target.room_id}`;
  } else if (action === "vote" || action === "entry" || action === "closePoll") {
    const [parent] =
      await sql`select * from ${sql(action === "entry" ? "stories" : "polls")} where id=${uuid(key)}`;
    if (!parent) fail(404, "Item not found");
    lookup = sql`id=${parent.room_id}`;
  } else
    lookup =
      action === "screen"
        ? sql`screen_token_hash=${hash(key)}`
        : sql`code=${key.toUpperCase()}`;
  const write = !["screen", "preview", "feed"].includes(action);
  const [room] =
    await sql`select * from rooms where ${lookup} ${write ? sql`for update` : sql``}`;
  if (!room) fail(404, "Room not found");
  const owner = room.owner_user_id === uid;
  const adminRead = action === "feed" && isAdminActor(actor);
  const [membership] =
    await sql`select from room_members where room_id=${room.id} and user_id=${uid}`;
  const dto = roomDTO(room);
  if (action === "preview")
    return { room: dto, is_owner: owner, is_member: !!membership };
  if (["update", "story", "poll", "closePoll", "moderate"].includes(action) && !owner)
    deny();
  if (!["join", "screen"].includes(action) && !owner && !membership && !adminRead) deny();
  if (
    dto.status !== "open" &&
    !(owner && ["feed", "moderate"].includes(action)) &&
    !adminRead
  )
    fail(409, "Room is closed", "ROOM_CLOSED");
  if (action === "screen")
    return { room: dto, ...(await feed(sql, room.id, null, false, true)) };
  if (action === "feed") {
    const hidden = url.searchParams.get("include_hidden") === "true";
    if (hidden && !owner && !adminRead) deny();
    return feed(sql, room.id, uid, hidden, false);
  }
  if (action === "join") {
    if (!membership) {
      const [members] = await sql`select count(*)::int n from room_members where room_id=${room.id}`;
      if (members.n >= 150) fail(409, "Room is full");
    }
    await sql`insert into room_members(room_id,user_id) values(${room.id},${uid}) on conflict do nothing`;
    return { joined: true, room: dto };
  }
  if (action === "update") {
    if (
      (b.theme !== undefined && !themes.includes(b.theme)) ||
      (b.status !== undefined && b.status !== "closed") ||
      (b.rotate_screen_token !== undefined && b.rotate_screen_token !== true)
    )
      fail(400, "Invalid room update");
    const secret = b.rotate_screen_token ? token() : null;
    const [updated] =
      await sql`update rooms set theme=${b.theme ?? room.theme},status=${b.status ?? room.status},screen_token_hash=${secret ? hash(secret) : room.screen_token_hash} where id=${room.id} returning *`;
    if (b.status === "closed") await emit(sql, room.id, "room_closed", {});
    if (b.theme) await emit(sql, room.id, "theme_updated", { theme: b.theme });
    return {
      room: roomDTO(updated),
      ...(secret
        ? { screen_url: new URL("/screen/" + secret, origin).href }
        : {}),
    };
  }
  if (action === "post" || action === "note") {
    const photo = action === "post";
    const cooldownSecs = photo
      ? parsePositiveInt(process.env.PHOTO_COOLDOWN_SECONDS, 20)
      : parsePositiveInt(process.env.NOTE_COOLDOWN_SECONDS, 15);
    const [quota] =
      await sql`select count(*)::int total, max(created_at)>now()-make_interval(secs=>${cooldownSecs}) cooling from ${sql(photo ? "posts" : "notes")} where room_id=${room.id} and author_user_id=${uid}`;
    if (quota.cooling || (photo && quota.total >= 15)) limited();
    let row;
    if (photo) {
      const asset = await claimAsset(sql, uid, verifiedAsset);
      [row] =
        await sql`insert into posts(room_id,author_user_id,image_url,cloudinary_public_id,frame_id) values(${room.id},${uid},${b.image_url},${asset},${string(b.frame_id ?? "classic", 80)}) returning id`;
    } else {
      const body = string(b.body, 280);
      if (
        /(?:^|[^\p{L}\p{M}])(?:fuck|shit|banchod|balchoda|বোকাচোদা|বালছাল)(?![\p{L}\p{M}])/iu.test(
          body.normalize("NFKC"),
        )
      )
        fail(400, "Please revise the note");
      [row] =
        await sql`insert into notes(room_id,author_user_id,body) values(${room.id},${uid},${body}) returning id`;
    }
    const [item] = await items(sql, action, room.id, uid, false, row.id);
    const result = { [action]: item };
    await emit(sql, room.id, "new_" + action, { [action]: { ...item, liked_by_me: false } });
    return result;
  }
  if (action === "story") {
    await sql`update stories set is_active=false where room_id=${room.id} and is_active`;
    [story] =
      await sql`insert into stories(room_id,prompt) values(${room.id},${string(b.prompt, 280)}) returning *`;
    return { story: await storyDTO(sql, story) };
  }
  if (action === "entry") {
    [story] = await sql`select * from stories where id=${key} and is_active`;
    if (!story) fail(409, "Story has ended");
    const asset = await claimAsset(sql, uid, verifiedAsset);
    const [entry] =
      await sql`insert into story_entries(story_id,author_user_id,image_url,cloudinary_public_id,sequence_order) select ${key},${uid},${b.image_url},${asset},coalesce(max(sequence_order),0)+1 from story_entries where story_id=${key} on conflict(story_id,author_user_id) do nothing returning id,image_url,sequence_order,created_at`;
    if (!entry) fail(409, "Already contributed");
    return { entry: { ...entry, author_name: actor.name } };
  }
  if (action === "like" || action === "vote") {
    await sql`delete from interactions where user_id=${uid} and created_at<=now()-interval '10 seconds'`;
    const [count] =
      await sql`select count(*)::int n from interactions where user_id=${uid}`;
    if (count.n >= 10) limited();
    await sql`insert into interactions(user_id) values(${uid})`;
  }
  if (action === "poll" || action === "vote" || action === "closePoll") {
    if (action === "closePoll") {
      [poll] = await sql`select * from polls where id=${key}`;
      if (!poll) fail(404, "Poll not found");
      if (poll.is_open) {
        [poll] = await sql`update polls set is_open=false where id=${key} returning *`;
      }
      const dto = await pollDTO(sql, poll, uid);
      await emit(sql, room.id, "poll_updated", {
        poll: { ...dto, user_voted_option_id: null },
      });
      return { poll: dto };
    }
    if (action === "poll") {
      if (
        !Array.isArray(b.options) ||
        b.options.length < 2 ||
        b.options.length > 4
      )
        fail(400, "Provide 2–4 options");
      await sql`update polls set is_open=false where room_id=${room.id} and is_open`;
      [poll] =
        await sql`insert into polls(room_id,question) values(${room.id},${string(b.question, 280)}) returning *`;
      for (const [i, option] of b.options.entries())
        await sql`insert into poll_options(poll_id,option_text,position) values(${poll.id},${string(option, 160)},${i})`;
    } else {
      [poll] = await sql`select * from polls where id=${key} and is_open`;
      if (!poll) fail(409, "Poll has ended");
      const [option] =
        await sql`select id from poll_options where id=${uuid(b.option_id)} and poll_id=${key}`;
      if (!option) fail(400, "Invalid poll option");
      const [vote] =
        await sql`insert into poll_votes(poll_id,option_id,user_id) values(${key},${option.id},${uid}) on conflict do nothing returning poll_id`;
      if (!vote) fail(409, "Already voted");
    }
    const dto = await pollDTO(sql, poll, uid);
    await emit(sql, room.id, "poll_updated", {
      poll: { ...dto, user_voted_option_id: null },
    });
    return { poll: dto };
  }
  const field = table === "notes" ? "moderation_status" : "visibility";
  [target] = await sql`select * from ${sql(table)} where id=${b.target_id}`;
  if (!target || target[field] === "deleted") fail(404, "Item not found");
  if (action !== "moderate" && target[field] !== "approved") deny();
  if (action === "like") {
    const removed =
      await sql`delete from likes where target_type=${b.target_type} and target_id=${target.id} and user_id=${uid} returning id`;
    if (!removed.length)
      await sql`insert into likes(target_type,target_id,user_id) values(${b.target_type},${target.id},${uid})`;
    const [row] =
      await sql`select count(*)::int like_count from likes where target_type=${b.target_type} and target_id=${target.id}`;
    return { liked: !removed.length, ...row };
  }
  const targetRef = { target_type: b.target_type, target_id: target.id };
  if (action === "report") {
    const autoHideThreshold = parsePositiveInt(process.env.REPORT_AUTO_HIDE_THRESHOLD, 3);
    await sql`insert into reports(reporter_user_id,target_type,target_id) values(${uid},${b.target_type},${target.id}) on conflict do nothing`;
    const [r] =
      await sql`select count(*)::int n from reports where target_type=${b.target_type} and target_id=${target.id}`;
    if (table !== "story_entries")
      await sql`update ${sql(table)} set report_count=${r.n} where id=${target.id}`;
    if (r.n >= autoHideThreshold) {
      await sql`update ${sql(table)} set ${sql(field)}='hidden' where id=${target.id}`;
      await emit(sql, room.id, "content_moderated", {
        ...targetRef,
        action: "hide",
      });
    }
    return { reported: true, auto_hidden: r.n >= autoHideThreshold };
  }
  if (b.room_id !== room.id) deny();
  const op = b.action;
  let assetToDestroy = null;
  if (["pin", "unpin"].includes(op) && table === "notes") {
    await sql`update notes set is_pinned=${op === "pin"} where id=${target.id}`;
  } else {
    const state = { hide: "hidden", restore: "approved", delete: "deleted" };
    if (!Object.hasOwn(state, op)) fail(400, "Invalid moderation action");
    if (op === "delete" && target.cloudinary_public_id) {
      assetToDestroy = target.cloudinary_public_id;
    }
    await sql`update ${sql(table)} set ${sql(field)}=${state[op]} where id=${target.id}`;
    if (op === "restore") {
      await sql`delete from reports where target_type=${b.target_type} and target_id=${target.id}`;
      if (table !== "story_entries")
        await sql`update ${sql(table)} set report_count=0 where id=${target.id}`;
    }
    if (op === "delete" && table === "notes")
      await sql`update notes set body='',is_pinned=false where id=${target.id}`;
    if (op === "delete" && table !== "notes")
      await sql`update ${sql(table)} set image_url='',cloudinary_public_id='' where id=${target.id}`;
  }
  await sql`insert into moderation_actions(room_id,actor_user_id,target_type,target_id,action) values(${room.id},${uid},${b.target_type},${target.id},${op})`;
  await emit(sql, room.id, "content_moderated", { ...targetRef, action: op });
  return {
    success: true,
    action: op,
    ...(assetToDestroy ? { _destroyAssets: [assetToDestroy] } : {}),
  };
}
export async function handle(req, { params }) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  try {
    const route = match(req.method, (await params).path.join("/"));
    let body = {};
    if (!["GET", "DELETE"].includes(req.method)) {
      try {
        body = await req.json();
      } catch {
        fail(400, "Invalid JSON");
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        fail(400, "Expected a JSON object");
    }
    if (route.action === "authSignup") {
      const throttle = checkSignupThrottle(req, body.email);
      const fullName = string(body.full_name, 80);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        fail(400, "Please enter a valid email address.");
      }
      if (password.length < 6 || password.length > 128) {
        fail(400, "Password must be at least 6 characters.");
      }
      throttle.recordFailure();
      const userId = randomUUID();
      const identityId = randomUUID();
      try {
        await db().begin(async (sql) => {
          const [existing] = await sql`
            select id from auth.users where lower(email) = ${email} limit 1
          `;
          if (existing) {
            fail(409, "An account with this email already exists. Please sign in.", "CONFLICT");
          }
          const appMeta = { provider: "email", providers: ["email"] };
          const userMeta = { full_name: fullName, email, email_verified: true };
          const idData = { sub: userId, email, email_verified: true, phone_verified: false };
          await sql`
            insert into auth.users(
              instance_id, id, aud, role, email, encrypted_password,
              email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
              created_at, updated_at, confirmation_token, recovery_token,
              email_change, email_change_token_new, phone_change,
              phone_change_token, reauthentication_token, is_sso_user, is_anonymous
            ) values (
              ${"00000000-0000-0000-0000-000000000000"}::uuid,
              ${userId}::uuid,
              'authenticated',
              'authenticated',
              ${email},
              extensions.crypt(${password}, extensions.gen_salt('bf', 10)),
              now(),
              ${sql.json(appMeta)},
              ${sql.json(userMeta)},
              now(), now(), '', '', '', '', '', '', '', false, false
            )
          `;
          await sql`
            insert into auth.identities(
              id, user_id, provider_id, provider, identity_data,
              last_sign_in_at, created_at, updated_at
            ) values (
              ${identityId}::uuid,
              ${userId}::uuid,
              ${userId},
              'email',
              ${sql.json(idData)},
              now(), now(), now()
            )
          `;
        });
      } catch (err) {
        if (err?.code === "23505") {
          fail(409, "An account with this email already exists. Please sign in.", "CONFLICT");
        }
        throw err;
      }
      return Response.json(
        { user: { id: userId, email }, confirmed: true },
        { headers },
      );
    }
    if (route.action === "adminLogin") {
      const throttle = checkAdminLoginThrottle(req, body.email);
      const email = verifyAdminCredentials(body.email, body.password);
      if (!email) {
        throttle.recordFailure();
        fail(401, "Invalid admin email or password", "UNAUTHORIZED");
      }
      throttle.clear();
      const sessionToken = createAdminSessionToken(email);
      headers.append("Set-Cookie", adminCookieHeader(sessionToken, 12 * 60 * 60, req));
      return Response.json({ authenticated: true, email }, { headers });
    }
    if (route.action === "adminLogout") {
      headers.append("Set-Cookie", adminCookieHeader("", 0, req));
      return Response.json({ authenticated: false }, { headers });
    }
    const actor = await identity(req);
    let verifiedAsset;
    if (["entry", "post"].includes(route.action)) {
      if (!actor?.id) fail(401, "Account sign-in required", "UNAUTHORIZED");
      verifiedAsset = await verifyAsset(actor.id, body);
    }
    const result = await db().begin((sql) =>
      run(sql, route, body, actor, new URL(req.url), headers, verifiedAsset),
    );
    if (Array.isArray(result?._destroyAssets) && result._destroyAssets.length > 0) {
      const assets = result._destroyAssets;
      delete result._destroyAssets;
      await Promise.allSettled(assets.map((pid) => destroyCloudinaryAsset(pid)));
    }
    const status = route.action === "health" && !result?.ok ? 503 : 200;
    return Response.json(result, { status, headers });
  } catch (e) {
    if (!e.status) console.error("VibeWall backend failure", e.name, e.code);
    return Response.json(
      {
        error: {
          code: e.status ? e.code : "INTERNAL_ERROR",
          message: e.status ? e.message : "Service unavailable",
        },
      },
      { status: e.status ?? 500, headers },
    );
  }
}
