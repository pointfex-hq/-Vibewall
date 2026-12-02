import type { PollDTO } from "@/types/vibewall";

/**
 * Shared realtime poll reducer across Wall, Host, and Venue Screen views.
 * - Retires closed (`is_open: false`) and superseded poll IDs so stale broadcasts
 *   cannot resurrect an ended poll.
 * - Prevents out-of-order vote counts from regressing `total_votes`.
 * - Preserves the local voter's recorded selection when broadcast payloads omit it.
 */
export function applyRealtimePollUpdate(
  current: PollDTO | null,
  incoming: PollDTO,
  retiredIds: Set<string>,
  preserveVoterChoice = false
): PollDTO | null {
  if (!incoming.is_open) {
    retiredIds.add(incoming.id);
    if (current && current.id !== incoming.id) {
      return current;
    }
    return null;
  }

  if (retiredIds.has(incoming.id)) {
    return current;
  }

  if (current && current.id !== incoming.id) {
    retiredIds.add(current.id);
    return incoming;
  }

  if (current && current.id === incoming.id) {
    if (incoming.total_votes < current.total_votes) {
      return current;
    }
    const userVoted = preserveVoterChoice
      ? incoming.user_voted_option_id ?? current.user_voted_option_id ?? null
      : incoming.user_voted_option_id;
    return { ...incoming, user_voted_option_id: userVoted };
  }

  return incoming;
}
