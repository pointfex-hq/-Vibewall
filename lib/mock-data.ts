import {
  RoomDTO,
  PostDTO,
  NoteDTO,
  PollDTO,
  FeedResponse,
  ThemeKey,
  AdminUserDTO,
  AdminRoomDTO,
  AdminFlaggedItemDTO,
  AdminOverviewResponse,
} from "@/types/vibewall";
import { broadcastLocalEvent } from "./supabase";

function mockError(status: number, message: string, code = "VALIDATION_ERROR"): never {
  throw Object.assign(new Error(message), { status, code });
}

function voterId(): string {
  if (typeof window !== "undefined") {
    try {
      const user = JSON.parse(localStorage.getItem("vibewall_mock_user") || "null");
      if (user?.id) return user.id;
    } catch {}
  }
  return "demo";
}

export interface MockStore {
  votes: Map<string, string>;
  users: Map<string, AdminUserDTO>;
  rooms: Map<string, RoomDTO & { screen_token: string; owner_id: string; owner_name: string }>;
  posts: Map<string, PostDTO & { room_code: string; report_count: number }>;
  notes: Map<string, NoteDTO & { room_code: string; report_count: number }>;
  polls: Map<string, PollDTO & { room_code: string }>;
}

// In-memory persistent singleton in Node / browser globalThis
const globalKey = Symbol.for("vibewall.mock.store");
const globalScope = globalThis as unknown as { [globalKey]?: MockStore };

// Resolves the author identity from the authenticated mock session
// (localStorage-backed mock user). Never falls back to a fabricated identity.
function resolveMockAuthor(): { author_name: string; author_avatar?: string } {
  let authorName = "";
  let authorAvatar: string | undefined;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("vibewall_mock_user");
      const parsed = raw ? JSON.parse(raw) : null;
      const meta = parsed?.user_metadata;
      if (typeof meta?.full_name === "string") authorName = meta.full_name.trim();
      if (typeof meta?.avatar_url === "string") authorAvatar = meta.avatar_url.trim();
    } catch {}
  }
  return { author_name: authorName, author_avatar: authorAvatar };
}

function initSeedStore(): MockStore {
  const users = new Map<string, AdminUserDTO>();
  const rooms = new Map<string, RoomDTO & { screen_token: string; owner_id: string; owner_name: string }>();
  const posts = new Map<string, PostDTO & { room_code: string; report_count: number }>();
  const notes = new Map<string, NoteDTO & { room_code: string; report_count: number }>();
  const polls = new Map<string, PollDTO & { room_code: string }>();

  const seedUsers: AdminUserDTO[] = [
    {
      id: "host-jitu-lead",
      display_name: "Jihadul Islam Jitu",
      email: "jitu.frontend@vibewall.app",
      avatar_url: "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_charismatic_south.png",
      oauth_provider: "google",
      rooms_count: 1,
      created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "guest-tanvir",
      display_name: "Tanvir Hasan",
      email: "tanvir.hasan@vibewall.app",
      avatar_url: "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_cheerful_young_south.png",
      oauth_provider: "google",
      rooms_count: 0,
      created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ];
  seedUsers.forEach((u) => users.set(u.id, u));

  // Default seed room: VIBE26
  const roomVibe26: RoomDTO & { screen_token: string; owner_id: string; owner_name: string } = {
    id: "room-vibe26-uuid",
    code: "VIBE26",
    title: "Dynamic University Fest 2026",
    theme: "midnight-neon",
    status: "open",
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    owner_id: "host-jitu-lead",
    owner_name: "Jihadul Islam Jitu",
    screen_token: "screen_token_vibe26_live",
  };
  rooms.set("VIBE26", roomVibe26);

  // Seed Posts
  const seedPosts: (PostDTO & { room_code: string; report_count: number })[] = [
    {
      id: "post-1",
      image_url: "/assets/dynamic_university_music_festival_crowd_at_night_with_purple_and_violet_neon.png",
      frame_id: "fest26",
      author_name: "Tanvir Hasan",
      author_avatar: "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_cheerful_young_south.png",
      like_count: 84,
      liked_by_me: true,
      visibility: "approved",
      created_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
    {
      id: "post-2",
      image_url: "/assets/group_of_diverse_university_students_laughing_and_posing_together_with_neon.png",
      frame_id: "neon",
      author_name: "Nabila & Crew",
      author_avatar: "/assets/stylized_modern_vector_avatar_portrait_of_a_cool_cheerful_college_girl_with.png",
      like_count: 59,
      liked_by_me: false,
      visibility: "approved",
      created_at: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
    {
      id: "post-3",
      image_url: "/assets/vibrant_university_night_music_festival_stage_with_glowing_violet_and_neon.png",
      frame_id: "classic",
      author_name: "Farhan Labib",
      author_avatar: "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_charismatic_south.png",
      like_count: 112,
      liked_by_me: true,
      visibility: "approved",
      created_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
    {
      id: "post-4",
      image_url: "/assets/cozy_lively_university_night_food_stall_illuminated_with_warm_fairy_lights_and.png",
      frame_id: "sunset",
      author_name: "Samiha Ahmed",
      author_avatar: "/assets/stylized_modern_vector_avatar_portrait_of_a_cool_cheerful_college_girl_with.png",
      like_count: 38,
      liked_by_me: false,
      visibility: "approved",
      created_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
  ];
  seedPosts.forEach((p) => posts.set(p.id, p));

  // Seed Notes
  const seedNotes: (NoteDTO & { room_code: string; report_count: number })[] = [
    {
      id: "note-1",
      body: "⚡ HEADLINER ALERT: The secret band soundcheck starts at 9:30 PM sharp at Main Stage!",
      author_name: "Fest Committee",
      is_pinned: true,
      like_count: 142,
      liked_by_me: true,
      moderation_status: "approved",
      created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
    {
      id: "note-2",
      body: "Lost a neon cyan powerbank near the robotics display booth. Finder gets a free cold coffee! ☕",
      author_name: "Rahim K.",
      is_pinned: false,
      like_count: 19,
      liked_by_me: false,
      moderation_status: "approved",
      created_at: new Date(Date.now() - 18 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
    {
      id: "note-3",
      body: "The laser light coordination with the drum solo just blew everyone's minds away 🔥🔥",
      author_name: "Adnan Chowdhury",
      is_pinned: false,
      like_count: 31,
      liked_by_me: false,
      moderation_status: "approved",
      created_at: new Date(Date.now() - 32 * 60 * 1000).toISOString(),
      room_code: "VIBE26",
      report_count: 0,
    },
  ];
  seedNotes.forEach((n) => notes.set(n.id, n));

  // Seed Poll
  const seedPoll: PollDTO & { room_code: string } = {
    id: "poll-fest-1",
    question: "Which artist do you want at the next university fest?",
    is_open: true,
    user_voted_option_id: "opt-1",
    total_votes: 340,
    options: [
      { id: "opt-1", option_text: "Arijit Singh", vote_count: 156 },
      { id: "opt-2", option_text: "Artcell", vote_count: 108 },
      { id: "opt-3", option_text: "Nemesis", vote_count: 76 },
    ],
    room_code: "VIBE26",
  };
  polls.set(seedPoll.id, seedPoll);

  return { rooms, posts, notes, polls, users, votes: new Map() };
}

export function getMockStore(): MockStore {
  if (!globalScope[globalKey]) {
    globalScope[globalKey] = initSeedStore();
  }
  return globalScope[globalKey]!;
}

function assertOpenRoom(code: string) {
  const room = mockDB.getRoom(code);
  if (!room) mockError(404, "Room not found");
  if (room.status !== "open") {
    mockError(409, room.status === "expired" ? "Room has expired" : "Room is closed", "ROOM_CLOSED");
  }
  return room;
}

// Helper query & mutation operations
export const mockDB = {
  registerUser(user?: { id?: string; email?: string; display_name?: string; avatar_url?: string; oauth_provider?: string }) {
    if (!user?.id) return;
    const store = getMockStore();
    const existing = store.users.get(user.id);
    store.users.set(user.id, {
      id: user.id,
      display_name: user.display_name || existing?.display_name || "Event Creator",
      email: user.email || existing?.email || null,
      avatar_url: user.avatar_url || existing?.avatar_url || null,
      oauth_provider: user.oauth_provider || existing?.oauth_provider || "email",
      rooms_count: existing?.rooms_count || 0,
      created_at: existing?.created_at || new Date().toISOString(),
    });
  },

  getActiveRooms(query = ""): RoomDTO[] {
    const term = query.trim().toLowerCase();
    const now = Date.now();
    const rooms = Array.from(getMockStore().rooms.values())
      .filter(({ status, expires_at, title, code }) =>
        status === "open" && Date.parse(expires_at) > now &&
        (title.toLowerCase().includes(term) || code.toLowerCase().includes(term)))
      .map(({ id, code, title, theme, status, expires_at }) =>
        ({ id, code, title, theme, status, expires_at }));
    return rooms.sort((a, b) =>
      Number(b.code.toLowerCase() === term) - Number(a.code.toLowerCase() === term) ||
      a.title.localeCompare(b.title) || a.code.localeCompare(b.code));
  },

  getMyRooms(ownerId: string): RoomDTO[] {
    if (!ownerId) return [];
    const now = Date.now();
    return Array.from(getMockStore().rooms.values())
      .filter((r) => r.owner_id === ownerId)
      .map(({ id, code, title, theme, status, expires_at, created_at, owner_name }) => ({
        id,
        code,
        title,
        theme,
        status: Date.parse(expires_at) <= now ? ("expired" as const) : status,
        expires_at,
        created_at,
        owner_name,
      }))
      .sort((a, b) => Date.parse(b.created_at || "0") - Date.parse(a.created_at || "0"));
  },

  deleteRoom(code: string) {
    const store = getMockStore();
    return store.rooms.delete(code.toUpperCase());
  },

  clearRooms() {
    const store = getMockStore();
    store.rooms.clear();
  },

  resetStore(empty = false) {
    if (empty) {
      const store = getMockStore();
      store.rooms.clear();
      store.posts.clear();
      store.notes.clear();
      store.polls.clear();
    } else {
      globalScope[globalKey] = initSeedStore();
    }
  },

  getRawRoom(code: string) {
    const store = getMockStore();
    return store.rooms.get(code.toUpperCase()) || null;
  },

  getPollRoom(pollId: string) {
    const store = getMockStore();
    const poll = store.polls.get(pollId);
    if (!poll) return null;
    return store.rooms.get(poll.room_code) || null;
  },

  getRoom(code: string): RoomDTO | null {
    const store = getMockStore();
    const room = store.rooms.get(code.toUpperCase());
    if (!room) return null;
    return {
      id: room.id,
      code: room.code,
      title: room.title,
      theme: room.theme,
      status: Date.parse(room.expires_at) <= Date.now() ? ("expired" as const) : room.status,
      expires_at: room.expires_at,
      created_at: room.created_at,
      owner_name: room.owner_name,
    };
  },

  getRoomByToken(token: string): RoomDTO | null {
    const trimmed = typeof token === "string" ? token.trim() : "";
    if (!trimmed) return null;
    const store = getMockStore();
    for (const r of store.rooms.values()) {
      if (r.screen_token === trimmed) {
        return {
          id: r.id,
          code: r.code,
          title: r.title,
          theme: r.theme,
          status: Date.parse(r.expires_at) <= Date.now() ? ("expired" as const) : r.status,
          expires_at: r.expires_at,
          created_at: r.created_at,
          owner_name: r.owner_name,
        };
      }
    }
    return null;
  },

  createRoom(params: { title: string; theme: ThemeKey; expires_in_hours: number; owner_id?: string; owner_name?: string }) {
    const store = getMockStore();
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let code = "";
    do {
      code = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    } while (store.rooms.has(code));
    const secret = "st_" + Math.random().toString(36).substring(2, 12);
    const ownerId = params.owner_id || "mock-user-owner";
    const ownerName = params.owner_name || store.users.get(ownerId)?.display_name || "Event Creator";
    const room: RoomDTO & { screen_token: string; owner_id: string; owner_name: string } = {
      id: "room-" + code.toLowerCase() + "-" + Date.now(),
      code,
      title: params.title,
      theme: params.theme,
      status: "open",
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + params.expires_in_hours * 60 * 60 * 1000).toISOString(),
      screen_token: secret,
      owner_id: ownerId,
      owner_name: ownerName,
    };
    store.rooms.set(code, room);
    return {
      room: mockDB.getRoom(code)!,
      qr_url: typeof window !== "undefined" ? `${window.location.origin}/r/${code}` : `http://localhost:3000/r/${code}`,
      screen_url: typeof window !== "undefined" ? `${window.location.origin}/screen/${secret}` : `http://localhost:3000/screen/${secret}`,
    };
  },

  updateRoom(code: string, updates: { theme?: ThemeKey; status?: "open" | "closed"; rotate_screen_token?: boolean }) {
    const validThemes: ThemeKey[] = [
      "midnight-neon",
      "minimal-paper",
      "campus-sunset",
      "emerald-fest",
      "shanta-after-dark",
      "rustic-carnival",
    ];
    if (
      (updates.theme !== undefined && !validThemes.includes(updates.theme)) ||
      (updates.status !== undefined && updates.status !== "closed") ||
      (updates.rotate_screen_token !== undefined && updates.rotate_screen_token !== true)
    ) {
      mockError(400, "Invalid room update", "VALIDATION_ERROR");
    }
    const store = getMockStore();
    const room = store.rooms.get(code.toUpperCase());
    if (!room) return null;

    if (updates.theme) {
      room.theme = updates.theme;
      broadcastLocalEvent(room.id, "theme_updated", { theme: updates.theme });
    }
    if (updates.status) {
      room.status = updates.status;
      if (updates.status === "closed") broadcastLocalEvent(room.id, "room_closed", {});
    }
    let newScreenUrl: string | undefined;
    if (updates.rotate_screen_token) {
      room.screen_token = "st_" + Math.random().toString(36).substring(2, 12);
      newScreenUrl = typeof window !== "undefined" ? `${window.location.origin}/screen/${room.screen_token}` : `http://localhost:3000/screen/${room.screen_token}`;
    }
    return { room: mockDB.getRoom(room.code)!, screen_url: newScreenUrl };
  },

  getFeed(code: string, includeHidden = false): FeedResponse {
    const store = getMockStore();
    const cleanCode = code.toUpperCase();
    if (!store.rooms.has(cleanCode)) mockError(404, "Room not found");
    const posts: PostDTO[] = [];
    for (const p of store.posts.values()) {
      if (p.room_code === cleanCode) {
        if (p.visibility === "approved" || (includeHidden && p.visibility === "hidden")) {
          posts.push(p);
        }
      }
    }
    posts.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    const pinned_notes: NoteDTO[] = [];
    const notes: NoteDTO[] = [];
    for (const n of store.notes.values()) {
      if (n.room_code === cleanCode) {
        if (n.moderation_status === "approved" || (includeHidden && n.moderation_status === "hidden")) {
          if (n.is_pinned) pinned_notes.push(n);
          else notes.push(n);
        }
      }
    }
    pinned_notes.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    notes.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    let active_poll: PollDTO | null = null;
    for (const pl of store.polls.values()) {
      if (pl.room_code === cleanCode && pl.is_open) {
        active_poll = { ...pl, user_voted_option_id: store.votes.get(pl.id + ":" + voterId()) ?? null };
        break;
      }
    }

    return { posts, pinned_notes, notes, active_poll };
  },

  createPost(code: string, data: { image_url: string; frame_id?: string; author_name?: string; author_avatar?: string }) {
    const store = getMockStore();
    const cleanCode = code.toUpperCase();
    const room = assertOpenRoom(cleanCode);
    const id = "post-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6);
    const post: PostDTO & { room_code: string; report_count: number } = {
      id,
      image_url: data.image_url,
      frame_id: data.frame_id || "classic",
      author_name: data.author_name || resolveMockAuthor().author_name || "Event Guest",
      author_avatar: data.author_avatar || resolveMockAuthor().author_avatar || "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_cheerful_young_south.png",
      like_count: 0,
      liked_by_me: false,
      visibility: "approved",
      created_at: new Date().toISOString(),
      room_code: cleanCode,
      report_count: 0,
    };
    store.posts.set(id, post);
    if (room) broadcastLocalEvent(room.id, "new_post", { post });
    return post;
  },

  createNote(code: string, body: string, authorName?: string) {
    if (typeof body !== "string" || !body.trim() || Array.from(body.trim()).length > 280) {
      mockError(400, "Invalid text value", "VALIDATION_ERROR");
    }
    const store = getMockStore();
    const cleanCode = code.toUpperCase();
    const room = assertOpenRoom(cleanCode);
    const id = "note-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6);
    const note: NoteDTO & { room_code: string; report_count: number } = {
      id,
      body: body.trim(),
      author_name: authorName || resolveMockAuthor().author_name || "Event Guest",
      is_pinned: false,
      like_count: 0,
      liked_by_me: false,
      moderation_status: "approved",
      created_at: new Date().toISOString(),
      room_code: cleanCode,
      report_count: 0,
    };
    store.notes.set(id, note);
    if (room) broadcastLocalEvent(room.id, "new_note", { note });
    return note;
  },

  toggleLike(targetType: "post" | "note", targetId: string) {
    const store = getMockStore();
    if (targetType === "post") {
      const post = store.posts.get(targetId);
      if (!post) mockError(404, "Post not found");
      post.liked_by_me = !post.liked_by_me;
      post.like_count += post.liked_by_me ? 1 : -1;
      return { liked: post.liked_by_me, like_count: post.like_count };
    } else {
      const note = store.notes.get(targetId);
      if (!note) mockError(404, "Note not found");
      note.liked_by_me = !note.liked_by_me;
      note.like_count += note.liked_by_me ? 1 : -1;
      return { liked: note.liked_by_me, like_count: note.like_count };
    }
  },

  votePoll(pollId: string, optionId: string, voterKey?: string) {
    const store = getMockStore();
    const poll = store.polls.get(pollId);
    if (!poll) mockError(404, "Poll not found");
    const room = assertOpenRoom(poll.room_code);
    const ballot = poll.id + ":" + (voterKey || voterId());
    if (!poll.is_open || store.votes.has(ballot)) mockError(409, "Poll closed or already voted");

    const opt = poll.options.find((o) => o.id === optionId);
    if (!opt) mockError(400, "Invalid poll option");

    opt.vote_count += 1;
    poll.total_votes += 1;
    store.votes.set(ballot, optionId);

    if (room) broadcastLocalEvent(room.id, "poll_updated", { poll });
    return { ...poll, user_voted_option_id: optionId };
  },

  closePoll(pollId: string) {
    const store = getMockStore();
    const poll = store.polls.get(pollId);
    if (!poll) mockError(404, "Poll not found");
    const room = assertOpenRoom(poll.room_code);
    poll.is_open = false;
    if (room) broadcastLocalEvent(room.id, "poll_updated", { poll });
    return poll;
  },

  createPoll(code: string, question: string, options: string[]) {
    if (typeof question !== "string" || !question.trim() || Array.from(question.trim()).length > 280) {
      mockError(400, "Invalid poll question", "VALIDATION_ERROR");
    }
    if (
      !Array.isArray(options) ||
      options.length < 2 ||
      options.length > 4 ||
      options.some((o) => typeof o !== "string" || !o.trim() || Array.from(o.trim()).length > 160)
    ) {
      mockError(400, "Provide 2–4 valid options", "VALIDATION_ERROR");
    }
    const store = getMockStore();
    const cleanCode = code.toUpperCase();
    const room = assertOpenRoom(cleanCode);
    for (const previous of store.polls.values()) {
      if (previous.room_code === cleanCode) previous.is_open = false;
    }
    const pollId = "poll-" + crypto.randomUUID();
    const poll: PollDTO & { room_code: string } = {
      id: pollId,
      question: question.trim(),
      is_open: true,
      user_voted_option_id: null,
      total_votes: 0,
      options: options.map((txt, i) => ({
        id: `opt-${pollId}-${i}`,
        option_text: txt.trim(),
        vote_count: 0,
      })),
      room_code: cleanCode,
    };
    store.polls.set(pollId, poll);
    if (room) broadcastLocalEvent(room.id, "poll_updated", { poll });
    return poll;
  },

  reportItem(targetType: "post" | "note", targetId: string) {
    const store = getMockStore();
    let autoHidden = false;
    let roomId = "";

    if (targetType === "post") {
      const p = store.posts.get(targetId);
      if (p) {
        p.report_count = (p.report_count || 0) + 1;
        if (p.report_count >= 3) {
          p.visibility = "hidden";
          autoHidden = true;
          const room = store.rooms.get(p.room_code);
          if (room) roomId = room.id;
        }
      }
    } else if (targetType === "note") {
      const n = store.notes.get(targetId);
      if (n) {
        n.report_count = (n.report_count || 0) + 1;
        if (n.report_count >= 3) {
          n.moderation_status = "hidden";
          autoHidden = true;
          const room = store.rooms.get(n.room_code);
          if (room) roomId = room.id;
        }
      }
    }

    if (autoHidden && roomId) {
      broadcastLocalEvent(roomId, "content_moderated", {
        target_type: targetType,
        target_id: targetId,
        action: "hide",
      });
    }

    return { reported: true, auto_hidden: autoHidden };
  },

  getModerationTargetRoom(targetType: "post" | "note", targetId: string) {
    const store = getMockStore();
    if (targetType === "post") {
      const post = store.posts.get(targetId);
      return post ? store.rooms.get(post.room_code) || null : null;
    }
    if (targetType === "note") {
      const note = store.notes.get(targetId);
      return note ? store.rooms.get(note.room_code) || null : null;
    }
    return null;
  },

  moderateItem(roomId: string, targetType: "post" | "note", targetId: string, action: "pin" | "unpin" | "hide" | "restore" | "delete") {
    if (targetType !== "post" && targetType !== "note") {
      mockError(400, "Invalid target type", "VALIDATION_ERROR");
    }
    const store = getMockStore();

    if (targetType === "note") {
      const note = store.notes.get(targetId);
      if (!note) mockError(404, "Note not found");
      const targetRoom = store.rooms.get(note.room_code);
      if (!targetRoom || targetRoom.id !== roomId) {
        mockError(403, "Room access required", "FORBIDDEN");
      }
      if (!["pin", "unpin", "hide", "restore", "delete"].includes(action)) {
        mockError(400, "Invalid moderation action", "VALIDATION_ERROR");
      }
      if (action === "pin") note.is_pinned = true;
      if (action === "unpin") note.is_pinned = false;
      if (action === "hide") note.moderation_status = "hidden";
      if (action === "restore") {
        note.moderation_status = "approved";
        note.report_count = 0;
      }
      if (action === "delete") store.notes.delete(targetId);
    } else {
      const post = store.posts.get(targetId);
      if (!post) mockError(404, "Post not found");
      const targetRoom = store.rooms.get(post.room_code);
      if (!targetRoom || targetRoom.id !== roomId) {
        mockError(403, "Room access required", "FORBIDDEN");
      }
      if (!["hide", "restore", "delete"].includes(action)) {
        mockError(400, "Invalid moderation action", "VALIDATION_ERROR");
      }
      if (action === "hide") post.visibility = "hidden";
      if (action === "restore") {
        post.visibility = "approved";
        post.report_count = 0;
      }
      if (action === "delete") store.posts.delete(targetId);
    }

    broadcastLocalEvent(roomId, "content_moderated", {
      target_type: targetType,
      target_id: targetId,
      action,
    });

    return { success: true, action };
  },

  getAdminOverview(): AdminOverviewResponse {
    const store = getMockStore();
    const now = Date.now();
    const roomValues = Array.from(store.rooms.values());

    const rooms: AdminRoomDTO[] = roomValues
      .map((r) => {
        const computedStatus = Date.parse(r.expires_at) <= now ? ("expired" as const) : r.status;
        let postsCount = 0;
        let notesCount = 0;
        let reportsCount = 0;
        for (const p of store.posts.values()) {
          if (p.room_code === r.code) {
            postsCount++;
            if (p.report_count > 0) reportsCount++;
          }
        }
        for (const n of store.notes.values()) {
          if (n.room_code === r.code) {
            notesCount++;
            if (n.report_count > 0) reportsCount++;
          }
        }
        const ownerUser = store.users.get(r.owner_id);
        return {
          id: r.id,
          code: r.code,
          title: r.title,
          theme: r.theme,
          status: computedStatus,
          expires_at: r.expires_at,
          created_at: r.created_at,
          owner_user_id: r.owner_id,
          owner_name: ownerUser?.display_name || r.owner_name || "Event Creator",
          owner_email: ownerUser?.email || null,
          posts_count: postsCount,
          notes_count: notesCount,
          reports_count: reportsCount,
        };
      })
      .sort((a, b) => Date.parse(b.created_at || "0") - Date.parse(a.created_at || "0"));

    const users: AdminUserDTO[] = Array.from(store.users.values()).map((u) => ({
      ...u,
      rooms_count: roomValues.filter((r) => r.owner_id === u.id).length,
    }));

    const flagged: AdminFlaggedItemDTO[] = [];
    for (const p of store.posts.values()) {
      if (p.visibility === "hidden" || p.report_count > 0) {
        const rm = store.rooms.get(p.room_code);
        flagged.push({
          target_type: "post",
          target_id: p.id,
          room_id: rm?.id || "",
          room_code: p.room_code,
          room_title: rm?.title || p.room_code,
          author_name: p.author_name,
          preview: "Photo submission",
          image_url: p.image_url,
          status: p.visibility,
          report_count: p.report_count,
          created_at: p.created_at,
        });
      }
    }
    for (const n of store.notes.values()) {
      if (n.moderation_status === "hidden" || n.report_count > 0) {
        const rm = store.rooms.get(n.room_code);
        flagged.push({
          target_type: "note",
          target_id: n.id,
          room_id: rm?.id || "",
          room_code: n.room_code,
          room_title: rm?.title || n.room_code,
          author_name: n.author_name,
          preview: n.body,
          status: n.moderation_status,
          report_count: n.report_count,
          created_at: n.created_at,
        });
      }
    }
    flagged.sort((a, b) => b.report_count - a.report_count);

    return {
      is_admin: true,
      stats: {
        total_users: users.length,
        total_rooms: rooms.length,
        open_rooms: rooms.filter((r) => r.status === "open").length,
        expired_or_closed_rooms: rooms.filter((r) => r.status !== "open").length,
        total_posts: store.posts.size,
        total_notes: store.notes.size,
        flagged_items: flagged.length,
      },
      users,
      rooms,
      flagged,
    };
  },

  adminUpdateRoom(code: string, updates: { theme?: ThemeKey; status?: "open" | "closed"; extend_hours?: number }) {
    const store = getMockStore();
    const room = store.rooms.get(code.toUpperCase());
    if (!room) mockError(404, "Room not found");
    if (
      updates.extend_hours !== undefined &&
      (!Number.isInteger(updates.extend_hours) || updates.extend_hours <= 0 || updates.extend_hours > 72)
    ) {
      mockError(400, "Invalid admin room update");
    }
    if (updates.theme) {
      room.theme = updates.theme;
      broadcastLocalEvent(room.id, "theme_updated", { theme: updates.theme });
    }
    if (updates.status) {
      room.status = updates.status;
      if (updates.status === "closed") broadcastLocalEvent(room.id, "room_closed", {});
    }
    if (updates.extend_hours && updates.extend_hours > 0) {
      const base = Math.max(Date.parse(room.expires_at), Date.now());
      room.expires_at = new Date(base + updates.extend_hours * 60 * 60 * 1000).toISOString();
    }
    return { room: mockDB.getRoom(room.code)! };
  },

  adminDeleteRoom(code: string) {
    const store = getMockStore();
    const upper = code.toUpperCase();
    const deleted = store.rooms.delete(upper);
    if (!deleted) mockError(404, "Room not found");
    for (const [id, p] of store.posts.entries()) if (p.room_code === upper) store.posts.delete(id);
    for (const [id, n] of store.notes.entries()) if (n.room_code === upper) store.notes.delete(id);
    for (const [id, pl] of store.polls.entries()) if (pl.room_code === upper) store.polls.delete(id);
    return { deleted: true, code: upper };
  },

  adminModerate(targetType: "post" | "note", targetId: string, action: "hide" | "restore" | "delete") {
    if (targetType !== "post" && targetType !== "note") {
      mockError(400, "Invalid target type", "VALIDATION_ERROR");
    }
    if (!["hide", "restore", "delete"].includes(action)) {
      mockError(400, "Invalid moderation action", "VALIDATION_ERROR");
    }
    const store = getMockStore();
    let roomCode = "";
    if (targetType === "post") {
      const p = store.posts.get(targetId);
      if (!p) mockError(404, "Post not found");
      roomCode = p.room_code;
      if (action === "delete") store.posts.delete(targetId);
      else if (action === "hide") p.visibility = "hidden";
      else {
        p.visibility = "approved";
        p.report_count = 0;
      }
    } else {
      const n = store.notes.get(targetId);
      if (!n) mockError(404, "Note not found");
      roomCode = n.room_code;
      if (action === "delete") store.notes.delete(targetId);
      else if (action === "hide") n.moderation_status = "hidden";
      else {
        n.moderation_status = "approved";
        n.report_count = 0;
      }
    }
    const room = store.rooms.get(roomCode);
    if (room) {
      broadcastLocalEvent(room.id, "content_moderated", {
        target_type: targetType,
        target_id: targetId,
        action,
      });
    }
    return { success: true, action };
  },
};
