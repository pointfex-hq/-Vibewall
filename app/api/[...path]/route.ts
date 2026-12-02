import { handle } from "../../../server/api.mjs";
import {
  adminCookieHeader,
  checkAdminLoginThrottle,
  createAdminSessionToken,
  verifyAdminCredentials,
  verifyAdminSessionCookie,
} from "../../../server/core.mjs";
import { NextRequest, NextResponse } from "next/server";
import { mockDB } from "@/lib/mock-data";

export const runtime = "nodejs";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

/**
 * Shared mock-mode error response helper — matches Playbook v2.1 §8:
 * `{ error: { code, message } }` with the same shape as the real backend.
 */
function errorResponse(status: number, code: string, message: string) {
  return jsonNoStore({ error: { code, message } }, status);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return handleRequest(req, await params);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return handleRequest(req, await params);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return handleRequest(req, await params);
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  return handleRequest(req, await params);
}

function parseMockUser(req: NextRequest): { id?: string; email?: string; display_name?: string; avatar_url?: string } | null {
  const raw = req.headers.get("x-vw-mock-user") || req.headers.get("x-vibewall-mock-user");
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(raw));
  } catch {
    return null;
  }
}

async function handleRequest(req: NextRequest, { path }: { path: string[] }) {
  if (
    process.env.NEXT_PUBLIC_USE_MOCK !== "true" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  ) {
    return handle(req, { params: Promise.resolve({ path }) });
  }

  const method = req.method;
  const pathStr = path.join("/");
  const url = new URL(req.url);
  const mockUser = parseMockUser(req);
  if (mockUser?.id) {
    mockDB.registerUser(mockUser);
  }

  let body: any = {};
  if (method !== "GET" && method !== "DELETE") {
    try {
      body = await req.json();
    } catch {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid JSON");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse(400, "VALIDATION_ERROR", "Expected a JSON object");
    }
  }

  try {
    const cookieAdmin = verifyAdminSessionCookie(req);
    const canAdmin = Boolean(cookieAdmin);
    const mockActor = cookieAdmin;

    // 0. Healthcheck & Admin Session / Auth Endpoints (Mock Preview Mode)
    if (method === "GET" && pathStr === "health") {
      return jsonNoStore({
        ok: true,
        mode: "mock",
        db: "in-memory",
        checks: {
          database: true,
          supabase: true,
          screen_pepper: true,
          cloudinary: true,
        },
      });
    }
    if (method === "GET" && pathStr === "admin/session") {
      return jsonNoStore({
        is_admin: canAdmin,
        email: canAdmin ? mockActor?.email || null : null,
        via: cookieAdmin ? "cookie" : null,
      });
    }
    if (method === "POST" && pathStr === "admin/login") {
      const throttle = checkAdminLoginThrottle(req, body.email);
      const email = verifyAdminCredentials(body.email, body.password);
      if (!email) {
        throttle.recordFailure();
        return errorResponse(401, "UNAUTHORIZED", "Invalid admin email or password");
      }
      throttle.clear();
      const tokenValue = createAdminSessionToken(email);
      const res = jsonNoStore({ authenticated: true, email });
      res.headers.append("Set-Cookie", adminCookieHeader(tokenValue, 12 * 60 * 60, req));
      return res;
    }
    if (method === "POST" && pathStr === "admin/logout") {
      const res = jsonNoStore({ authenticated: false });
      res.headers.append("Set-Cookie", adminCookieHeader("", 0, req));
      return res;
    }

    // 1. POST /api/rooms
    if (method === "POST" && pathStr === "rooms") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Account sign-in required");
      const hours = body.expires_in_hours ?? 24;
      if (!Number.isInteger(hours) || hours <= 0 || hours > 24) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid duration (1-24 hours)");
      }
      const res = mockDB.createRoom({
        title: body.title || "Untitled Room",
        theme: body.theme || "midnight-neon",
        expires_in_hours: hours,
        owner_id: mockUser.id,
        owner_name: mockUser.display_name,
      });
      const rawCreated = mockDB.getRawRoom(res.room.code);
      return jsonNoStore({
        ...res,
        qr_url: new URL(`/r/${res.room.code}`, url.origin).href,
        screen_url: new URL(`/screen/${rawCreated?.screen_token || ""}`, url.origin).href,
      });
    }

    // 1b. GET /api/rooms - List active public rooms
    if (method === "GET" && path.length === 1 && path[0] === "rooms") {
      const rooms = mockDB.getActiveRooms(url.searchParams.get("q") || "");
      return jsonNoStore({ rooms });
    }

    // 1c. GET /api/my-rooms - List rooms created by the current signed-in user
    if (method === "GET" && pathStr === "my-rooms") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      return jsonNoStore({ rooms: mockDB.getMyRooms(mockUser.id) });
    }

    // 2. GET /api/rooms/[code]
    if (method === "GET" && path.length === 2 && path[0] === "rooms") {
      const room = mockDB.getRoom(path[1]);
      const rawRoom = mockDB.getRawRoom(path[1]);
      if (!room || !rawRoom) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      const origin = url.origin;
      const isOwner = Boolean(mockUser?.id && rawRoom.owner_id === mockUser.id);
      const screen_token = isOwner ? rawRoom.screen_token : undefined;
      const screen_url =
        isOwner && screen_token
          ? `${origin}/screen/${encodeURIComponent(screen_token)}`
          : undefined;
      return jsonNoStore({
        room,
        is_owner: isOwner,
        is_member: Boolean(mockUser?.id),
        ...(screen_token ? { screen_token, screen_url } : {}),
      });
    }

    // 3. POST /api/rooms/[code]/join
    if (method === "POST" && path.length === 3 && path[0] === "rooms" && path[2] === "join") {
      const room = mockDB.getRoom(path[1]);
      if (!room) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      if (room.status !== "open") return errorResponse(409, "ROOM_CLOSED", "Room is " + room.status);
      return jsonNoStore({ joined: true, room });
    }

    // 4. PATCH /api/rooms/[code]
    if (method === "PATCH" && path.length === 2 && path[0] === "rooms") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      const existing = mockDB.getRoom(path[1]);
      const rawExisting = mockDB.getRawRoom(path[1]);
      if (!existing || !rawExisting) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      if (rawExisting.owner_id !== mockUser.id) {
        return errorResponse(403, "FORBIDDEN", "Only the room host can update room settings");
      }
      if (existing.status !== "open") {
        return errorResponse(409, "ROOM_CLOSED", "Room is closed");
      }
      const res = mockDB.updateRoom(path[1], body);
      if (!res) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      return jsonNoStore(res);
    }

    // 5. GET /api/rooms/[code]/feed
    if (method === "GET" && path.length === 3 && path[0] === "rooms" && path[2] === "feed") {
      const room = mockDB.getRoom(path[1]);
      const rawRoom = mockDB.getRawRoom(path[1]);
      if (!room || !rawRoom) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      const includeHidden = url.searchParams.get("include_hidden") === "true";
      const isOwner = Boolean(mockUser?.id && rawRoom.owner_id === mockUser.id);
      if (includeHidden && !isOwner && !canAdmin) {
        return errorResponse(403, "FORBIDDEN", "Room access required");
      }
      const feed = mockDB.getFeed(path[1], includeHidden);
      return jsonNoStore(feed);
    }

    // 6. GET /api/screen/[token]
    if (method === "GET" && path.length === 2 && path[0] === "screen") {
      const room = mockDB.getRoomByToken(path[1]);
      if (!room) return errorResponse(404, "VALIDATION_ERROR", "Invalid screen token");
      const liveRoom = mockDB.getRoom(room.code);
      if (!liveRoom || liveRoom.status !== "open") {
        return errorResponse(409, "ROOM_CLOSED", "Room is closed");
      }
      const feed = mockDB.getFeed(liveRoom.code, false);
      return jsonNoStore({
        room: liveRoom,
        posts: feed.posts,
        pinned_notes: feed.pinned_notes,
        notes: feed.notes,
        active_poll: feed.active_poll,
      });
    }

    // 7. POST /api/rooms/[code]/posts
    if (method === "POST" && path.length === 3 && path[0] === "rooms" && path[2] === "posts") {
      const post = mockDB.createPost(path[1], body);
      return jsonNoStore({ post });
    }

    // 8. POST /api/rooms/[code]/notes
    if (method === "POST" && path.length === 3 && path[0] === "rooms" && path[2] === "notes") {
      const note = mockDB.createNote(path[1], body.body, body.author_name);
      return jsonNoStore({ note });
    }

    // 9. POST /api/rooms/[code]/polls
    if (method === "POST" && path.length === 3 && path[0] === "rooms" && path[2] === "polls") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      const rawRoom = mockDB.getRawRoom(path[1]);
      if (!rawRoom) return errorResponse(404, "VALIDATION_ERROR", "Room not found");
      if (rawRoom.owner_id !== mockUser.id) return errorResponse(403, "FORBIDDEN", "Room access required");
      const poll = mockDB.createPoll(path[1], body.question, body.options);
      return jsonNoStore({ poll });
    }

    // 12. POST /api/polls/[id]/vote
    if (method === "POST" && path.length === 3 && path[0] === "polls" && path[2] === "vote") {
      const poll = mockDB.votePoll(path[1], body.option_id, mockUser?.id);
      return jsonNoStore({ poll });
    }

    // 12b. POST /api/polls/[id]/close
    if (method === "POST" && path.length === 3 && path[0] === "polls" && path[2] === "close") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      const pollRoom = mockDB.getPollRoom(path[1]);
      if (!pollRoom) return errorResponse(404, "VALIDATION_ERROR", "Poll not found");
      if (pollRoom.owner_id !== mockUser.id) return errorResponse(403, "FORBIDDEN", "Room access required");
      const poll = mockDB.closePoll(path[1]);
      return jsonNoStore({ poll });
    }

    // Admin Endpoints (Mock Demo Mode)
    if (method === "GET" && pathStr === "admin/overview") {
      if (!mockActor) return errorResponse(401, "UNAUTHORIZED", "Super Admin authentication required");
      if (!canAdmin) return errorResponse(403, "FORBIDDEN", "Super Admin access required");
      return jsonNoStore(mockDB.getAdminOverview());
    }
    if (method === "PATCH" && path.length === 3 && path[0] === "admin" && path[1] === "rooms") {
      if (!mockActor) return errorResponse(401, "UNAUTHORIZED", "Super Admin authentication required");
      if (!canAdmin) return errorResponse(403, "FORBIDDEN", "Super Admin access required");
      return jsonNoStore(mockDB.adminUpdateRoom(path[2], body));
    }
    if (method === "DELETE" && path.length === 3 && path[0] === "admin" && path[1] === "rooms") {
      if (!mockActor) return errorResponse(401, "UNAUTHORIZED", "Super Admin authentication required");
      if (!canAdmin) return errorResponse(403, "FORBIDDEN", "Super Admin access required");
      return jsonNoStore(mockDB.adminDeleteRoom(path[2]));
    }
    if (method === "POST" && pathStr === "admin/moderation") {
      if (!mockActor) return errorResponse(401, "UNAUTHORIZED", "Super Admin authentication required");
      if (!canAdmin) return errorResponse(403, "FORBIDDEN", "Super Admin access required");
      return jsonNoStore(mockDB.adminModerate(body.target_type, body.target_id, body.action));
    }

    // 13. POST /api/likes/toggle
    if (method === "POST" && pathStr === "likes/toggle") {
      const res = mockDB.toggleLike(body.target_type, body.target_id);
      return jsonNoStore(res);
    }

    // 14. POST /api/reports
    if (method === "POST" && pathStr === "reports") {
      const res = mockDB.reportItem(body.target_type, body.target_id);
      return jsonNoStore(res);
    }

    // 15. POST /api/moderation
    if (method === "POST" && pathStr === "moderation") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      if (body.target_type !== "post" && body.target_type !== "note") {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid target type");
      }
      const targetRoom = mockDB.getModerationTargetRoom(body.target_type, body.target_id);
      if (!targetRoom) return errorResponse(404, "VALIDATION_ERROR", "Item not found");
      if (targetRoom.id !== body.room_id || targetRoom.owner_id !== mockUser.id) {
        return errorResponse(403, "FORBIDDEN", "Room access required");
      }
      const res = mockDB.moderateItem(body.room_id, body.target_type, body.target_id, body.action);
      return jsonNoStore(res);
    }

    // 16. POST /api/cloudinary/sign
    if (method === "POST" && pathStr === "cloudinary/sign") {
      if (!mockUser?.id) return errorResponse(401, "UNAUTHORIZED", "Sign in required");
      return jsonNoStore({
        signature: "mock_sig_" + Date.now(),
        timestamp: Math.floor(Date.now() / 1000),
        cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "demo",
        api_key: "mock_key",
      });
    }

    return errorResponse(404, "VALIDATION_ERROR", "Route not found");
  } catch (err: any) {
    return jsonNoStore(
      { error: { code: err?.code || "INTERNAL_ERROR", message: err?.message || "Internal Error" } },
      err?.status || 500
    );
  }
}
