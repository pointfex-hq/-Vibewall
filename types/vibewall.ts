export type ThemeKey =
  | "midnight-neon"
  | "minimal-paper"
  | "campus-sunset"
  | "emerald-fest"
  | "shanta-after-dark"
  | "rustic-carnival";

export interface RoomDTO {
  id: string;
  code: string;
  title: string;
  theme: ThemeKey;
  status: "open" | "closed" | "expired";
  expires_at: string;
  created_at?: string;
  owner_id?: string;
  owner_name?: string;
  screen_token?: string;
  screen_url?: string;
}

export interface AdminUserDTO {
  id: string;
  display_name: string;
  email: string | null;
  avatar_url?: string | null;
  oauth_provider: string;
  rooms_count: number;
  created_at: string;
}

export interface AdminRoomDTO extends RoomDTO {
  owner_user_id: string;
  owner_name: string;
  owner_email: string | null;
  posts_count: number;
  notes_count: number;
  reports_count: number;
}

export interface AdminFlaggedItemDTO {
  target_type: "post" | "note";
  target_id: string;
  room_id: string;
  room_code: string;
  room_title: string;
  author_name: string;
  preview: string;
  image_url?: string;
  status: "approved" | "hidden";
  report_count: number;
  created_at: string;
}

export interface AdminOverviewResponse {
  is_admin: boolean;
  stats: {
    total_users: number;
    total_rooms: number;
    open_rooms: number;
    expired_or_closed_rooms: number;
    total_posts: number;
    total_notes: number;
    flagged_items: number;
  };
  users: AdminUserDTO[];
  rooms: AdminRoomDTO[];
  flagged: AdminFlaggedItemDTO[];
}

export interface PostDTO {
  id: string;
  image_url: string;
  frame_id: string;
  author_name: string;
  author_avatar?: string;
  like_count: number;
  liked_by_me: boolean;
  visibility: "approved" | "hidden";
  created_at: string;
}

export interface NoteDTO {
  id: string;
  body: string;
  author_name: string;
  is_pinned: boolean;
  like_count: number;
  liked_by_me: boolean;
  moderation_status: "approved" | "hidden";
  created_at: string;
}

export interface PollOptionDTO {
  id: string;
  option_text: string;
  vote_count: number;
}

export interface PollDTO {
  id: string;
  question: string;
  is_open: boolean;
  user_voted_option_id: string | null;
  total_votes: number;
  options: PollOptionDTO[];
}

export interface FeedResponse {
  posts: PostDTO[];
  pinned_notes: NoteDTO[];
  notes: NoteDTO[];
  active_poll: PollDTO | null;
}

export interface ScreenResponse extends FeedResponse {
  room: RoomDTO;
}

export interface RoomPreviewResponse {
  room: RoomDTO;
  is_owner: boolean;
  is_member: boolean;
  screen_token?: string;
  screen_url?: string;
}

export interface CreateRoomResponse {
  room: RoomDTO;
  qr_url: string;
  screen_url: string;
}

export interface JoinRoomResponse {
  joined: boolean;
  room: RoomDTO;
}

export interface UpdateRoomResponse {
  room: RoomDTO;
  screen_url?: string;
}

export interface SignResponse {
  signature: string;
  timestamp: number;
  cloud_name: string;
  api_key: string;
}

export interface ModerationActionPayload {
  room_id: string;
  target_type: "post" | "note";
  target_id: string;
  action: "pin" | "unpin" | "hide" | "restore" | "delete";
}

export interface ModerationResponse {
  success: boolean;
  action: string;
}

export interface RealtimeEventPayloads {
  new_post: { post: PostDTO };
  new_note: { note: NoteDTO };
  content_moderated: {
    target_type: "post" | "note";
    target_id: string;
    action: "pin" | "unpin" | "hide" | "restore" | "delete";
  };
  poll_updated: { poll: PollDTO };
  theme_updated: { theme: ThemeKey };
}
