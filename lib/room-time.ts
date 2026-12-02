import type { RoomDTO } from "@/types/vibewall";

/**
 * @purpose Shared room expiration & countdown formatting helper across Landing,
 * Wall, Host Panel, and Super Admin views.
 */
export function isRoomExpired(room?: Pick<RoomDTO, "status" | "expires_at"> | null): boolean {
  if (!room) return false;
  if (room.status === "expired") return true;
  const ts = Date.parse(room.expires_at);
  return Number.isFinite(ts) && ts <= Date.now();
}

export function formatRoomExpiry(
  expiresAt?: string,
  status?: RoomDTO["status"]
): string {
  if (status === "closed") return "Closed by host";
  if (!expiresAt) return "Active";
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0 || status === "expired") {
    return "Expired";
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `Expires in ${days}d ${remHours}h`;
  }
  if (hours > 0) return `Expires in ${hours}h ${minutes}m`;
  return `Expires in ${Math.max(1, minutes)}m`;
}
