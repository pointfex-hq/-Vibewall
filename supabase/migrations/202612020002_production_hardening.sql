-- Add production query indexes and allow platform Super Admin moderation log attribution.
set search_path = wall, public;

create index if not exists idx_rooms_owner_created
  on wall.rooms (owner_user_id, created_at desc);

create index if not exists idx_rooms_status_expires
  on wall.rooms (status, expires_at);

create index if not exists idx_reports_target
  on wall.reports (target_type, target_id);

create index if not exists idx_likes_target
  on wall.likes (target_type, target_id);

create index if not exists idx_moderation_actions_room_created
  on wall.moderation_actions (room_id, created_at desc);

alter table wall.moderation_actions
  alter column actor_user_id drop not null;

alter table wall.moderation_actions
  add column if not exists actor_label text;
