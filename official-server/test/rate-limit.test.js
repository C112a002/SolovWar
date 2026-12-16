import assert from "node:assert/strict";
import test from "node:test";
import { io as socketClient } from "socket.io-client";
import { createMultiplayerServer } from "../src/app.js";
import { AuthError } from "../src/worker-auth.js";

const ORIGIN = "http://localhost";

async function startServer(t) {
  const server = createMultiplayerServer({
    authenticate: async (token) => {
      if (typeof token !== "string" || token.length < 20) throw new AuthError("AUTH_REQUIRED");
      return { discordId: "12345678901234567", displayName: "Rate test" };
    },
    allowedOrigins: [ORIGIN]
  });
  await new Promise((resolve, reject) => {
    server.httpServer.once("error", reject);
    server.httpServer.listen(0, "127.0.0.1", resolve);
  });
  const address = server.httpServer.address();
  t.after(async () => server.close());
  return `http://127.0.0.1:${address.port}`;
}

function connect(baseUrl) {
  return new Promise((resolve, reject) => {
    const socket = socketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
      auth: { discordSession: "rate-limit-test-session" },
      extraHeaders: { Origin: ORIGIN }
    });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function onceEvent(socket, eventName, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`timed out waiting for ${eventName}`));
    }, timeoutMs);
    const handler = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    socket.once(eventName, handler);
  });
}

test("player state rate limit emits RATE_LIMITED after the allowed burst", async (t) => {
  const baseUrl = await startServer(t);
  const socket = await connect(baseUrl);
  t.after(() => socket.close());
  const joined = await new Promise((resolve) => socket.emit("server:join", { serverId: "server-1" }, resolve));
  assert.equal(joined.ok, true);

  const errorEvent = onceEvent(socket, "server:error");
  const state = {
    position: { x: 1, y: 1.7, z: 2 },
    rotation: { x: 0, y: 0 },
    crouch: 0,
    slide: 0,
    ads: 0,
    weapon: "rifle"
  };
  for (let index = 0; index < 31; index += 1) socket.emit("player:state", state);
  assert.equal((await errorEvent).code, "RATE_LIMITED");
});
