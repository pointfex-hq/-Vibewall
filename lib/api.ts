import {
  AdminOverviewResponse,
  CreateRoomResponse,
  FeedResponse,
  JoinRoomResponse,
  ModerationActionPayload,
  ModerationResponse,
  NoteDTO,
  PollDTO,
  PostDTO,
  RoomDTO,
  RoomPreviewResponse,
  ScreenResponse,
  SignResponse,
  ThemeKey,
  UpdateRoomResponse,
} from "@/types/vibewall";
import { getCurrentUser, supabase } from "./supabase";
import { isMockMode, isSupabaseConfigured } from "./config";

const USE_MOCK = isMockMode();

async function getAuthHeader(): Promise<HeadersInit> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  // Attach the real Supabase access token in real mode, or mock identity metadata in mock mode.
  if (!isMockMode() && isSupabaseConfigured()) {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session?.access_token) {
        headers["Authorization"] = `Bearer ${data.session.access_token}`;
      }
    } catch {}
  } else if (isMockMode() && typeof window !== "undefined") {
    try {
      const user = await getCurrentUser();
      if (user?.id) {
        headers["X-VW-Mock-User"] = encodeURIComponent(
          JSON.stringify({
            id: user.id,
            email: user.email || null,
            display_name: user.user_metadata?.full_name || "Event Creator",
            avatar_url: user.user_metadata?.avatar_url || null,
          })
        );
      }
    } catch {}
  }
  return headers;
}

async function requestResponse(path: string, options: RequestInit = {}): Promise<Response> {
  const headers = await getAuthHeader();
  // Keep the refresh-aware send helper from main while surfacing network
  // failures as structured errors (issue #24) for the ErrorState UI.
  const send = async (authHeaders: HeadersInit): Promise<Response> => {
    try {
      return await fetch(path, {
        ...options,
        headers: {
          ...authHeaders,
          ...(options.headers || {}),
        },
      });
    } catch (netErr: any) {
      const err = new Error(
        netErr?.message || "Network connection error. Please check your internet connection."
      ) as any;
      err.status = 0;
      err.code = "NETWORK_ERROR";
      err.isNetwork = true;
      throw err;
    }
  };

  let res = await send(headers);
  if (res.status === 401 && new Headers(headers).has("Authorization")) {
    const { data } = await supabase.auth.refreshSession();
    if (data.session) res = await send({ ...headers, Authorization: `Bearer ${data.session.access_token}` });
  }

  if (!res.ok) {
    let errorJson: any = null;
    try {
      errorJson = await res.json();
    } catch {}
    const message = errorJson?.error?.message || `HTTP error ${res.status}`;
    const err = new Error(message) as any;
    err.status = res.status;
    err.code =
      errorJson?.error?.code ||
      (res.status === 401
        ? "UNAUTHORIZED"
        : res.status === 403
        ? "FORBIDDEN"
        : res.status === 404
        ? "NOT_FOUND"
        : res.status >= 500
        ? "SERVER_ERROR"
        : "REQUEST_FAILED");
    err.isNetwork = false;
    throw err;
  }

  return res;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await requestResponse(path, options);
  return (await res.json()) as T;
}

export const api = {
  // 1. POST /api/rooms
  async createRoom(data: {
    title: string;
    theme?: ThemeKey;
    expires_in_hours?: number;
  }): Promise<CreateRoomResponse> {
    return request<CreateRoomResponse>("/api/rooms", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // 1b. GET /api/rooms - List active public rooms
  async getActiveRooms(query = ""): Promise<RoomDTO[]> {
    const search = query ? "?" + new URLSearchParams({ q: query }) : "";
    const { rooms } = await request<{ rooms: RoomDTO[] }>("/api/rooms" + search);
    return rooms;
  },

  // 1c. GET /api/my-rooms - List rooms created by current user
  async getMyRooms(): Promise<RoomDTO[]> {
    const { rooms } = await request<{ rooms: RoomDTO[] }>("/api/my-rooms");
    return rooms;
  },

  // 2. GET /api/rooms/[code]
  async getRoomPreview(code: string): Promise<RoomPreviewResponse> {
    return request<RoomPreviewResponse>(`/api/rooms/${encodeURIComponent(code)}`);
  },

  // 3. POST /api/rooms/[code]/join
  async joinRoom(code: string): Promise<JoinRoomResponse> {
    return request<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  // 4. PATCH /api/rooms/[code]
  async updateRoom(
    code: string,
    updates: {
      theme?: ThemeKey;
      status?: "open" | "closed";
      rotate_screen_token?: boolean;
    }
  ): Promise<UpdateRoomResponse> {
    return request<UpdateRoomResponse>(`/api/rooms/${encodeURIComponent(code)}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },

  // 5. GET /api/rooms/[code]/feed
  async getFeed(code: string, includeHidden = false): Promise<FeedResponse> {
    const query = includeHidden ? "?include_hidden=true" : "";
    return request<FeedResponse>(`/api/rooms/${encodeURIComponent(code)}/feed${query}`);
  },

  // 6. GET /api/screen/[token]
  async getScreenData(token: string): Promise<ScreenResponse> {
    return request<ScreenResponse>(`/api/screen/${encodeURIComponent(token)}`);
  },

  // 7. POST /api/rooms/[code]/posts
  async createPost(
    code: string,
    data: {
      image_url: string;
      cloudinary_public_id: string;
      frame_id?: string;
      author_name?: string;
      author_avatar?: string;
    }
  ): Promise<{ post: PostDTO }> {
    return request<{ post: PostDTO }>(`/api/rooms/${encodeURIComponent(code)}/posts`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // 8. POST /api/rooms/[code]/notes
  async createNote(code: string, body: string, authorName?: string): Promise<{ note: NoteDTO }> {
    return request<{ note: NoteDTO }>(`/api/rooms/${encodeURIComponent(code)}/notes`, {
      method: "POST",
      body: JSON.stringify(authorName ? { body, author_name: authorName } : { body }),
    });
  },

  // 11. POST /api/rooms/[code]/polls
  async createPoll(
    code: string,
    data: { question: string; options: string[] }
  ): Promise<{ poll: PollDTO }> {
    return request<{ poll: PollDTO }>(`/api/rooms/${encodeURIComponent(code)}/polls`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  // 12. POST /api/polls/[pollId]/vote
  async votePoll(pollId: string, optionId: string): Promise<{ poll: PollDTO }> {
    return request<{ poll: PollDTO }>(`/api/polls/${encodeURIComponent(pollId)}/vote`, {
      method: "POST",
      body: JSON.stringify({ option_id: optionId }),
    });
  },

  // 12b. POST /api/polls/[pollId]/close
  async closePoll(pollId: string): Promise<{ poll: PollDTO }> {
    return request<{ poll: PollDTO }>(`/api/polls/${encodeURIComponent(pollId)}/close`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  // Admin APIs (enforced server-side via ADMIN_EMAILS / ADMIN_USER_IDS)
  async getAdminOverview(): Promise<AdminOverviewResponse> {
    return request<AdminOverviewResponse>("/api/admin/overview");
  },

  async adminUpdateRoom(
    code: string,
    updates: { theme?: ThemeKey; status?: "open" | "closed"; extend_hours?: number }
  ): Promise<{ room: RoomDTO }> {
    return request<{ room: RoomDTO }>(`/api/admin/rooms/${encodeURIComponent(code)}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },

  async adminDeleteRoom(code: string): Promise<{ deleted: boolean; code: string }> {
    return request<{ deleted: boolean; code: string }>(`/api/admin/rooms/${encodeURIComponent(code)}`, {
      method: "DELETE",
    });
  },

  async adminModerate(payload: {
    target_type: "post" | "note";
    target_id: string;
    action: "hide" | "restore" | "delete";
  }): Promise<ModerationResponse> {
    return request<ModerationResponse>("/api/admin/moderation", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getAdminSession(): Promise<{
    is_admin: boolean;
    email: string | null;
    via: "cookie" | "oauth" | null;
  }> {
    return request("/api/admin/session");
  },

  async adminLogin(email: string, password: string): Promise<{ authenticated: boolean; email: string }> {
    return request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },

  async adminLogout(): Promise<{ authenticated: boolean }> {
    return request("/api/admin/logout", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  // 13. POST /api/likes/toggle
  async toggleLike(
    targetType: "post" | "note",
    targetId: string
  ): Promise<{ liked: boolean; like_count: number }> {
    return request<{ liked: boolean; like_count: number }>("/api/likes/toggle", {
      method: "POST",
      body: JSON.stringify({ target_type: targetType, target_id: targetId }),
    });
  },

  // 14. POST /api/reports
  async reportContent(
    targetType: "post" | "note",
    targetId: string
  ): Promise<{ reported: boolean; auto_hidden: boolean }> {
    return request<{ reported: boolean; auto_hidden: boolean }>("/api/reports", {
      method: "POST",
      body: JSON.stringify({ target_type: targetType, target_id: targetId }),
    });
  },

  // 15. POST /api/moderation
  async moderateContent(payload: ModerationActionPayload): Promise<ModerationResponse> {
    return request<ModerationResponse>("/api/moderation", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  // 16. POST /api/cloudinary/sign
  async getSignSignature(folder = "vibewall"): Promise<SignResponse & { uploadParams: Record<string, string | number> }> {
    if (USE_MOCK) {
      return {
        signature: "mock_signature_" + Date.now(),
        timestamp: Math.floor(Date.now() / 1000),
        cloud_name: "demo",
        api_key: "mock_api_key",
        uploadParams: {},
      };
    }
    const response = await requestResponse("/api/cloudinary/sign", {
      method: "POST",
      body: JSON.stringify({ folder }),
    });
    const params = response.headers.get("X-VibeWall-Upload-Params");
    if (!params) throw new Error("Missing signed upload parameters");
    const signed: SignResponse = await response.json();
    return { ...signed, uploadParams: JSON.parse(params) };
  },

  // Direct Cloudinary Upload workflow
  async uploadPhoto(file: File): Promise<{ image_url: string; cloudinary_public_id: string }> {
    if (USE_MOCK) {
      // In mock mode, convert image to data URL so uploaded image appears in live feed
      const previewUrl = await fileToDataUrl(file);
      return {
        image_url: previewUrl,
        cloudinary_public_id: "vibewall/mock-" + Math.random().toString(36).substring(2, 9),
      };
    }

    // Real Cloudinary flow
    const signData = await api.getSignSignature("vibewall");
    const formData = new FormData();
    formData.append("file", file);
    formData.append("api_key", signData.api_key);
    formData.append("signature", signData.signature);
    for (const [key, value] of Object.entries(signData.uploadParams)) {
      formData.append(key, String(value));
    }

    const cloudRes = await fetch(
      `https://api.cloudinary.com/v1_1/${signData.cloud_name}/image/upload`,
      {
        method: "POST",
        body: formData,
      }
    );

    if (!cloudRes.ok) {
      throw new Error("Failed to upload image to Cloudinary");
    }

    const cloudData = await cloudRes.json();
    return {
      image_url: cloudData.secure_url,
      cloudinary_public_id: cloudData.public_id,
    };
  },
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}
