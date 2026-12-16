import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter } from "../src/protocol.js";

test("rate limiter enforces a window, resets after expiry, and clears disconnected socket buckets", () => {
  let now = 0;
  const limiter = createRateLimiter(() => now);
  const socket = { id: "socket-a" };

  assert.equal(limiter(socket, "player:state", 1, 1000), true);
  assert.equal(limiter(socket, "player:state", 1, 1000), false);
  now = 1000;
  assert.equal(limiter(socket, "player:state", 1, 1000), true);
  assert.equal(limiter(socket, "player:state", 1, 1000), false);

  limiter.clearSocket(socket.id);
  assert.equal(limiter(socket, "player:state", 1, 1000), true);
});
