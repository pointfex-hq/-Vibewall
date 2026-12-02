import assert from "node:assert/strict";
import test from "node:test";
import { applyRealtimePollUpdate } from "../lib/poll-sync.ts";
import { formatRoomExpiry, isRoomExpired } from "../lib/room-time.ts";

test("applyRealtimePollUpdate preserves local vote and blocks stale/regressing updates", () => {
  const retired = new Set();
  const basePoll = {
    id: "poll-1",
    question: "Best act?",
    is_open: true,
    user_voted_option_id: "opt-a",
    total_votes: 5,
    options: [
      { id: "opt-a", option_text: "Band A", vote_count: 3 },
      { id: "opt-b", option_text: "Band B", vote_count: 2 },
    ],
  };

  // Remote vote broadcast omits user_voted_option_id (null): preserve voter choice on wall
  const remoteVote = {
    ...basePoll,
    user_voted_option_id: null,
    total_votes: 6,
    options: [
      { id: "opt-a", option_text: "Band A", vote_count: 3 },
      { id: "opt-b", option_text: "Band B", vote_count: 3 },
    ],
  };
  const updated = applyRealtimePollUpdate(basePoll, remoteVote, retired, true);
  assert.equal(updated.total_votes, 6);
  assert.equal(updated.user_voted_option_id, "opt-a");

  // Out-of-order vote regression (5 < 6) is ignored
  const regressed = applyRealtimePollUpdate(updated, { ...basePoll, user_voted_option_id: null, total_votes: 4 }, retired, true);
  assert.equal(regressed.total_votes, 6);
  assert.equal(regressed.user_voted_option_id, "opt-a");

  // Closing poll retires its ID and clears active_poll
  const closed = applyRealtimePollUpdate(updated, { ...remoteVote, is_open: false }, retired, true);
  assert.equal(closed, null);
  assert.ok(retired.has("poll-1"));

  // Late arriving is_open: true packet for retired poll-1 cannot resurrect it
  const zombie = applyRealtimePollUpdate(closed, { ...remoteVote, is_open: true, total_votes: 7 }, retired, true);
  assert.equal(zombie, null);

  // Launching new poll-2 while poll-1 is still active directly supersedes poll-1 & retires poll-1
  const retiredDirect = new Set();
  const superseded = applyRealtimePollUpdate(basePoll, { ...basePoll, id: "poll-2", total_votes: 0, user_voted_option_id: null }, retiredDirect, false);
  assert.equal(superseded.id, "poll-2");
  assert.ok(retiredDirect.has("poll-1"));
  assert.equal(superseded.user_voted_option_id, null); // preserveVoterChoice = false (host / screen)

  // Delayed poll-1 vote or close cannot overwrite poll-2
  const delayedOldVote = applyRealtimePollUpdate(superseded, { ...basePoll, total_votes: 99 }, retiredDirect, false);
  assert.equal(delayedOldVote.id, "poll-2");
  const afterStaleClose = applyRealtimePollUpdate(superseded, { ...remoteVote, is_open: false }, retiredDirect, false);
  assert.equal(afterStaleClose.id, "poll-2");
});

test("room-time helpers handle expired, closed, and open timestamps consistently", () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const future = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  assert.equal(isRoomExpired({ status: "open", expires_at: past }), true);
  assert.equal(isRoomExpired({ status: "closed", expires_at: future }), false);
  assert.equal(formatRoomExpiry(past, "open"), "Expired");
  assert.equal(formatRoomExpiry(future, "closed"), "Closed by host");
  assert.match(formatRoomExpiry(future, "open"), /^Expires in /);
});
