import assert from "node:assert/strict";
import test from "node:test";
import { io as socketClient } from "socket.io-client";
import { createMultiplayerServer } from "../src/app.js";
import { AuthError } from "../src/worker-auth.js";

const ORIGIN = "http://localhost";

function testAuthenticator(token) {
  if (!token) throw new AuthError("AUTH_REQUIRED");
  if (token === "expired-session-token") throw new AuthError("INVALID_SESSION");
  if (token === "banned-session-token") throw new AuthError("PLAYER_BANNED");
  if (token === "worker-down-session-token") throw new AuthError("AUTH_SERVICE_UNAVAILABLE");
  const discordId = token.startsWith("shared-discord-")
    ? "12345678901234567"
    : String(10000000000000000n + BigInt([...token].reduce((sum, char) => sum + char.charCodeAt(0), 0)));
  return {
    discordId,
    displayName: token.slice(0, 18)
  };
}

async function startServer(t) {
  const server = createMultiplayerServer({ authenticate: testAuthenticator, allowedOrigins: [ORIGIN] });
  await new Promise((resolve, reject) => {
    server.httpServer.once("error", reject);
    server.httpServer.listen(0, "127.0.0.1", resolve);
  });
  const address = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  t.after(async () => server.close());
  return { server, baseUrl };
}

function connect(baseUrl, { token = "valid-session-alpha-001", origin = ORIGIN } = {}) {
  return new Promise((resolve, reject) => {
    const options = {
      transports: ["websocket"],
      reconnection: false,
      timeout: 2000,
      auth: token ? { discordSession: token } : {}
    };
    if (origin) options.extraHeaders = { Origin: origin };
    const socket = socketClient(baseUrl, options);
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error("socket connection timed out"));
    }, 2500);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once("connect_error", (error) => {
      clearTimeout(timer);
      socket.close();
      reject(error);
    });
  });
}

function join(socket, serverId = "server-1", name = "測試玩家") {
  return new Promise((resolve) => socket.emit("server:join", { serverId, name }, resolve));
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

async function expectConnectError(baseUrl, token, expectedCode, origin = ORIGIN) {
  await assert.rejects(connect(baseUrl, { token, origin }), (error) => error.message === expectedCode);
}

test("health and route manifest are public and explicitly report ranked results disabled", async (t) => {
  const { baseUrl } = await startServer(t);
  const healthResponse = await fetch(`${baseUrl}/health`);
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.ok, true);
  assert.equal(health.rankedResultsEnabled, false);
  assert.equal(health.roomCount, 3);

  const routesResponse = await fetch(`${baseUrl}/manus-routes.json`);
  assert.deepEqual(await routesResponse.json(), { routes: [] });
});

test("authentication and Origin failures fail closed", async (t) => {
  const { baseUrl } = await startServer(t);
  await expectConnectError(baseUrl, "", "AUTH_REQUIRED");
  await expectConnectError(baseUrl, "expired-session-token", "INVALID_SESSION");
  await expectConnectError(baseUrl, "banned-session-token", "PLAYER_BANNED");
  await expectConnectError(baseUrl, "worker-down-session-token", "AUTH_SERVICE_UNAVAILABLE");
  await assert.rejects(connect(baseUrl, { token: "valid-session-no-origin", origin: null }));
  await assert.rejects(connect(baseUrl, { token: "valid-session-wrong-origin", origin: "https://untrusted.example" }));
});

test("two authenticated players join one server, synchronize bounded state, and receive casual damage only", async (t) => {
  const { baseUrl } = await startServer(t);
  const first = await connect(baseUrl, { token: "valid-session-alpha-001" });
  const second = await connect(baseUrl, { token: "valid-session-bravo-001" });
  t.after(() => { first.close(); second.close(); });

  const firstJoin = await join(first, "server-1", "Alpha");
  assert.equal(firstJoin.ok, true);
  assert.equal(firstJoin.server.rankedEligible, false);
  const firstId = firstJoin.playerId;

  const serverState = onceEvent(first, "server:state");
  const secondJoin = await join(second, "server-1", "Bravo");
  assert.equal(secondJoin.ok, true);
  assert.equal((await serverState).players.length, 2);

  const stateUpdate = onceEvent(first, "player:state");
  second.emit("player:state", {
    position: { x: 10, y: 1.7, z: -3 },
    rotation: { x: 0.2, y: 7 },
    health: 0,
    kills: 999,
    crouch: 1,
    slide: 0,
    ads: 0.5,
    weapon: "rifle"
  });
  const remotePlayer = await stateUpdate;
  assert.equal(remotePlayer.id, secondJoin.playerId);
  assert.equal(remotePlayer.health, 100);
  assert.equal(remotePlayer.kills, undefined);
  assert.ok(remotePlayer.rotation.y >= -Math.PI && remotePlayer.rotation.y <= Math.PI);

  const damage = onceEvent(second, "combat:damage");
  first.emit("combat:hit", { targetId: secondJoin.playerId, amount: 19, head: false });
  const damageEvent = await damage;
  assert.equal(damageEvent.targetId, secondJoin.playerId);
  assert.equal(damageEvent.amount, 19);
  assert.equal(damageEvent.ranked, false);

  const invalidHit = onceEvent(first, "server:error");
  first.emit("combat:hit", { targetId: secondJoin.playerId, amount: 1000, head: true });
  assert.equal((await invalidHit).code, "INVALID_HIT");

  const isolatedState = onceEvent(first, "server:state");
  second.emit("server:leave");
  const afterLeave = await isolatedState;
  assert.equal(afterLeave.players.some((player) => player.id === secondJoin.playerId), false);
  assert.equal(firstJoin.playerId, firstId);
});

test("public server capacity is four and same Discord identity cannot take a second seat", async (t) => {
  const { baseUrl } = await startServer(t);
  const clients = [];
  for (let index = 0; index < 5; index += 1) {
    const token = index === 0 ? "shared-discord-session-alpha" : `capacity-player-${index}-session`;
    clients.push(await connect(baseUrl, { token }));
  }
  t.after(() => clients.forEach((client) => client.close()));

  for (let index = 0; index < 4; index += 1) {
    assert.equal((await join(clients[index], "server-1", `P${index}`)).ok, true);
  }
  const full = await join(clients[4], "server-1", "P4");
  assert.deepEqual(full, { ok: false, error: "SERVER_FULL" });

  const move = await join(clients[0], "server-2", "P0 moved");
  assert.equal(move.ok, true);
  const duplicateClient = await connect(baseUrl, { token: "shared-discord-session-bravo" });
  t.after(() => duplicateClient.close());
  const duplicate = await join(duplicateClient, "server-1", "P0 duplicate");
  assert.deepEqual(duplicate, { ok: false, error: "DUPLICATE_PLAYER" });
});

test("valid state and damage events remain isolated to the sender's room", async (t) => {
  const { baseUrl } = await startServer(t);
  const sender = await connect(baseUrl, { token: "valid-isolation-sender-session" });
  const sameRoom = await connect(baseUrl, { token: "valid-isolation-target-session" });
  const otherRoom = await connect(baseUrl, { token: "valid-isolation-otherroom-session" });
  t.after(() => { sender.close(); sameRoom.close(); otherRoom.close(); });

  assert.equal((await join(sender, "server-1", "Sender")).ok, true);
  const targetJoin = await join(sameRoom, "server-1", "Target");
  assert.equal(targetJoin.ok, true);
  assert.equal((await join(otherRoom, "server-2", "Other room")).ok, true);

  let gotCrossRoomEvent = false;
  otherRoom.on("player:state", () => { gotCrossRoomEvent = true; });
  otherRoom.on("combat:damage", () => { gotCrossRoomEvent = true; });

  const stateUpdate = onceEvent(sameRoom, "player:state");
  sender.emit("player:state", {
    position: { x: 2, y: 1.7, z: -4 },
    rotation: { x: 0, y: 0.5 },
    health: 0,
    kills: 99,
    weapon: "rifle"
  });
  assert.equal((await stateUpdate).health, 100);

  const damage = onceEvent(sameRoom, "combat:damage");
  sender.emit("combat:hit", { targetId: targetJoin.playerId, amount: 1, head: false });
  assert.equal((await damage).targetId, targetJoin.playerId);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(gotCrossRoomEvent, false);
});

test("rooms are isolated and invalid player state is rejected", async (t) => {
  const { baseUrl } = await startServer(t);
  const one = await connect(baseUrl, { token: "isolated-player-one-001" });
  const two = await connect(baseUrl, { token: "isolated-player-two-001" });
  t.after(() => { one.close(); two.close(); });
  assert.equal((await join(one, "server-1", "One")).ok, true);
  assert.equal((await join(two, "server-2", "Two")).ok, true);

  let gotCrossRoomEvent = false;
  two.on("player:state", () => { gotCrossRoomEvent = true; });
  const error = onceEvent(one, "server:error");
  one.emit("player:state", { position: { x: 1e12, y: 0, z: 0 }, rotation: { x: 0, y: 0 }, weapon: "rifle" });
  assert.equal((await error).code, "INVALID_PLAYER_STATE");
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(gotCrossRoomEvent, false);
});
