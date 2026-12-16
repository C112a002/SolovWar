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
      const discordId = token.includes("owner") ? "11111111111111111" : "22222222222222222";
      return { discordId, displayName: token.slice(0, 18) };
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

function connect(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const socket = socketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
      auth: { discordSession: token },
      extraHeaders: { Origin: ORIGIN }
    });
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function join(socket, serverId = "server-1") {
  return new Promise((resolve) => socket.emit("server:join", { serverId }, resolve));
}

function onceEvent(socket, eventName, timeoutMs = 2500, predicate = () => true) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`timed out waiting for ${eventName}`));
    }, timeoutMs);
    const handler = (value) => {
      if (!predicate(value)) return;
      clearTimeout(timer);
      socket.off(eventName, handler);
      resolve(value);
    };
    socket.on(eventName, handler);
  });
}

test("disconnect removes a player's seat and allows the same Discord identity to rejoin", async (t) => {
  const baseUrl = await startServer(t);
  const owner = await connect(baseUrl, "disconnect-owner-session");
  const departing = await connect(baseUrl, "disconnect-other-session");
  t.after(() => { owner.close(); departing.close(); });

  assert.equal((await join(owner)).ok, true);
  const departingJoin = await join(departing);
  assert.equal(departingJoin.ok, true);

  const updatedState = onceEvent(owner, "server:state", 2500, (state) =>
    !state.players.some((player) => player.id === departingJoin.playerId)
  );
  departing.disconnect();
  const state = await updatedState;
  assert.equal(state.players.some((player) => player.id === departingJoin.playerId), false);

  const health = await (await fetch(`${baseUrl}/health`)).json();
  assert.equal(health.connectedPlayers, 1);

  const reconnected = await connect(baseUrl, "disconnect-other-session");
  t.after(() => reconnected.close());
  assert.equal((await join(reconnected)).ok, true);
});

test("Socket.IO disconnects clients that exceed the configured maximum payload size", async (t) => {
  const baseUrl = await startServer(t);
  const socket = await connect(baseUrl, "oversized-payload-test-session");
  t.after(() => socket.close());
  assert.equal((await join(socket)).ok, true);

  const disconnected = onceEvent(socket, "disconnect");
  socket.emit("player:state", "x".repeat(20 * 1024));
  const reason = await disconnected;
  assert.equal(typeof reason, "string");
});
