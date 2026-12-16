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
      const idSum = [...token].reduce((sum, character) => sum + character.charCodeAt(0), 0);
      return { discordId: String(10000000000000000n + BigInt(idSum)), displayName: token.slice(0, 18) };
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

function join(socket) {
  return new Promise((resolve) => socket.emit("server:join", { serverId: "server-1" }, resolve));
}

function onceError(socket, timeoutMs = 1500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("server:error", handler);
      reject(new Error("timed out waiting for server:error"));
    }, timeoutMs);
    const handler = (value) => {
      clearTimeout(timer);
      resolve(value);
    };
    socket.once("server:error", handler);
  });
}

test("join, shot, and hit events each enforce their own per-socket rate limit", async (t) => {
  const baseUrl = await startServer(t);
  const attacker = await connect(baseUrl, "rate-limit-attacker-session");
  const target = await connect(baseUrl, "rate-limit-target-session");
  t.after(() => { attacker.close(); target.close(); });
  assert.equal((await join(attacker)).ok, true);
  const targetJoin = await join(target);
  assert.equal(targetJoin.ok, true);

  const joinError = onceError(attacker);
  for (let index = 0; index < 4; index += 1) attacker.emit("server:join", { serverId: "server-1" });
  assert.equal((await joinError).code, "RATE_LIMITED");

  const shotError = onceError(attacker);
  for (let index = 0; index < 13; index += 1) attacker.emit("combat:shot", { weapon: "rifle" });
  assert.equal((await shotError).code, "RATE_LIMITED");

  const hitError = onceError(attacker);
  for (let index = 0; index < 13; index += 1) {
    attacker.emit("combat:hit", { targetId: targetJoin.playerId, amount: 1, head: false });
  }
  assert.equal((await hitError).code, "RATE_LIMITED");
});
