import http from "node:http";
import { Server as SocketServer } from "socket.io";
import {
  CLEAR_SWEEP_KILL_LIMIT,
  MAX_DAMAGE_PER_HIT,
  MAX_MESSAGE_BYTES,
  createRateLimiter,
  isRecord,
  parseHit,
  parsePlayerState,
  sanitizeName
} from "./protocol.js";
import { AuthError } from "./worker-auth.js";

const PUBLIC_SERVER_DEFINITIONS = [
  { id: "server-1", name: "SolovWar 公開伺服器 1", region: "公開", maxPlayers: 4 },
  { id: "server-2", name: "SolovWar 公開伺服器 2", region: "公開", maxPlayers: 4 },
  { id: "server-3", name: "SolovWar 公開伺服器 3", region: "公開", maxPlayers: 4 }
];
const DEFAULT_ALLOWED_ORIGINS = ["https://c112a002.github.io"];

function jsonResponse(response, statusCode, body) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

function publicPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    position: { ...player.position },
    rotation: { ...player.rotation },
    health: player.health,
    crouch: player.crouch,
    slide: player.slide,
    ads: player.ads,
    weapon: player.weapon
  };
}

function createRoom(definition) {
  return { ...definition, players: new Map(), clearTriggered: false };
}

function isAllowedIdentity(identity) {
  return identity
    && typeof identity.discordId === "string"
    && /^\d{17,20}$/.test(identity.discordId)
    && typeof identity.displayName === "string";
}

export function parseAllowedOrigins(value) {
  if (!value) return [...DEFAULT_ALLOWED_ORIGINS];
  const origins = String(value).split(",").map((part) => part.trim()).filter(Boolean);
  return [...new Set(origins)];
}

export function createMultiplayerServer({
  authenticate,
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  clock = Date.now
} = {}) {
  if (typeof authenticate !== "function") throw new TypeError("authenticate function is required");
  const originSet = new Set(allowedOrigins);
  const rooms = new Map(PUBLIC_SERVER_DEFINITIONS.map((definition) => [definition.id, createRoom(definition)]));
  const rateAllowed = createRateLimiter(clock);

  const httpServer = http.createServer((request, response) => {
    const url = new URL(request.url || "/", "http://localhost");
    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse(response, 200, {
        ok: true,
        service: "solovwar-multiplayer-staging",
        protocolVersion: "solovwar-socketio-v1",
        rankedResultsEnabled: false,
        roomCount: rooms.size,
        connectedPlayers: [...rooms.values()].reduce((sum, room) => sum + room.players.size, 0)
      });
    }
    if (request.method === "GET" && url.pathname === "/manus-routes.json") {
      return jsonResponse(response, 200, { routes: [] });
    }
    if (request.method === "GET" && url.pathname === "/") {
      return jsonResponse(response, 200, {
        service: "SolovWar 官方多人伺服器（測試）",
        status: "staging",
        rankedResultsEnabled: false
      });
    }
    return jsonResponse(response, 404, { error: "not_found" });
  });

  const io = new SocketServer(httpServer, {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    maxHttpBufferSize: MAX_MESSAGE_BYTES,
    pingInterval: 25_000,
    pingTimeout: 20_000,
    cors: {
      origin: (origin, callback) => callback(null, Boolean(origin && originSet.has(origin))),
      methods: ["GET", "POST"],
      credentials: false
    },
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(origin && originSet.has(origin) ? null : "ORIGIN_NOT_ALLOWED", Boolean(origin && originSet.has(origin)));
    }
  });

  io.use(async (socket, next) => {
    const sessionToken = socket.handshake.auth?.discordSession;
    if (typeof sessionToken !== "string" || sessionToken.length < 20 || sessionToken.length > 8192) {
      return next(new Error("AUTH_REQUIRED"));
    }
    try {
      const identity = await authenticate(sessionToken);
      if (!isAllowedIdentity(identity)) return next(new Error("INVALID_SESSION"));
      socket.data.discordId = identity.discordId;
      socket.data.displayName = sanitizeName(identity.displayName);
      socket.data.rates = new Map();
      return next();
    } catch (error) {
      const code = error instanceof AuthError && [
        "AUTH_REQUIRED",
        "INVALID_SESSION",
        "PLAYER_BANNED",
        "AUTH_SERVICE_UNAVAILABLE"
      ].includes(error.code) ? error.code : "AUTH_SERVICE_UNAVAILABLE";
      return next(new Error(code));
    }
  });

  const publicServerList = () => PUBLIC_SERVER_DEFINITIONS.map((definition) => {
    const room = rooms.get(definition.id);
    const players = room.players.size;
    return { ...definition, players, full: players >= definition.maxPlayers };
  });
  const snapshot = (room) => ({
    id: room.id,
    name: room.name,
    region: room.region,
    maxPlayers: room.maxPlayers,
    rankedEligible: false,
    players: [...room.players.values()].map(publicPlayer)
  });
  const broadcastServerList = () => io.emit("server:list", publicServerList());

  function emitProtocolError(socket, code) {
    socket.emit("server:error", { code, rankedResultsEnabled: false });
  }

  function isRateAllowed(socket, eventName, limit) {
    if (rateAllowed(socket, eventName, limit, 1000)) return true;
    emitProtocolError(socket, "RATE_LIMITED");
    return false;
  }

  function leaveCurrentServer(socket) {
    const serverId = socket.data.serverId;
    if (!serverId) return;
    const room = rooms.get(serverId);
    if (room) {
      room.players.delete(socket.id);
      if (room.players.size === 0) room.clearTriggered = false;
    }
    socket.leave(serverId);
    delete socket.data.serverId;
    if (room) io.to(serverId).emit("server:state", snapshot(room));
    broadcastServerList();
  }

  function triggerClear(room, originId) {
    if (room.clearTriggered) return;
    room.clearTriggered = true;
    for (const player of room.players.values()) {
      if (player.id !== originId) player.health = 0;
    }
    io.to(room.id).emit("combat:clear", { originId, ranked: false });
    io.to(room.id).emit("server:state", snapshot(room));
  }

  io.on("connection", (socket) => {
    socket.emit("server:list", publicServerList());

    socket.on("server:join", (payload, reply) => {
      if (!isRateAllowed(socket, "server:join", 4)) return;
      if (!isRecord(payload) || typeof payload.serverId !== "string") {
        if (typeof reply === "function") reply({ ok: false, error: "INVALID_ROOM" });
        return;
      }
      const room = rooms.get(payload.serverId);
      if (!room) {
        if (typeof reply === "function") reply({ ok: false, error: "SERVER_NOT_FOUND" });
        return;
      }
      const duplicate = [...rooms.values()].some((candidateRoom) =>
        [...candidateRoom.players.values()].some((player) =>
          player.discordId === socket.data.discordId && player.id !== socket.id
        )
      );
      if (duplicate) {
        if (typeof reply === "function") reply({ ok: false, error: "DUPLICATE_PLAYER" });
        return;
      }
      if (room.players.size >= room.maxPlayers && !room.players.has(socket.id)) {
        if (typeof reply === "function") reply({ ok: false, error: "SERVER_FULL" });
        return;
      }
      if (socket.data.serverId && socket.data.serverId !== room.id) leaveCurrentServer(socket);

      const name = sanitizeName(payload.name, socket.data.displayName);
      let player = room.players.get(socket.id);
      if (!player) {
        player = {
          id: socket.id,
          discordId: socket.data.discordId,
          name,
          position: { x: 0, y: 1.7, z: 0 },
          rotation: { x: 0, y: 0 },
          health: 100,
          crouch: 0,
          slide: 0,
          ads: 0,
          weapon: "rifle",
          kills: 0
        };
        room.players.set(socket.id, player);
      } else {
        player.name = name;
      }
      socket.data.serverId = room.id;
      socket.join(room.id);
      if (typeof reply === "function") reply({ ok: true, playerId: socket.id, server: snapshot(room) });
      io.to(room.id).emit("server:state", snapshot(room));
      broadcastServerList();
    });

    socket.on("server:leave", () => leaveCurrentServer(socket));

    socket.on("player:state", (value) => {
      if (!isRateAllowed(socket, "player:state", 30)) return;
      const serverId = socket.data.serverId;
      const room = serverId ? rooms.get(serverId) : null;
      const player = room?.players.get(socket.id);
      if (!room || !player) return emitProtocolError(socket, "NOT_IN_SERVER");
      const state = parsePlayerState(value);
      if (!state) return emitProtocolError(socket, "INVALID_PLAYER_STATE");
      Object.assign(player, state);
      // Client-provided health, kills, identity and result fields are deliberately ignored.
      socket.to(room.id).emit("player:state", publicPlayer(player));
    });

    socket.on("combat:shot", (value) => {
      if (!isRateAllowed(socket, "combat:shot", 12)) return;
      const serverId = socket.data.serverId;
      const room = serverId ? rooms.get(serverId) : null;
      const player = room?.players.get(socket.id);
      if (!room || !player) return emitProtocolError(socket, "NOT_IN_SERVER");
      if (!isRecord(value) || typeof value.weapon !== "string" || value.weapon.length > 24) {
        return emitProtocolError(socket, "INVALID_SHOT");
      }
      if (value.weapon === "__clear_sweep__") {
        if (player.kills >= CLEAR_SWEEP_KILL_LIMIT) triggerClear(room, player.id);
        else emitProtocolError(socket, "CLEAR_NOT_EARNED");
        return;
      }
      if (value.weapon !== "rifle" && value.weapon !== "knife") return emitProtocolError(socket, "INVALID_SHOT");
      socket.to(room.id).emit("combat:shot", { playerId: socket.id, weapon: value.weapon, ranked: false });
    });

    socket.on("combat:hit", (value) => {
      if (!isRateAllowed(socket, "combat:hit", 12)) return;
      const serverId = socket.data.serverId;
      const room = serverId ? rooms.get(serverId) : null;
      const attacker = room?.players.get(socket.id);
      const hit = parseHit(value);
      const target = room?.players.get(hit?.targetId || "");
      if (!room || !attacker) return emitProtocolError(socket, "NOT_IN_SERVER");
      if (!hit || !target || target.id === attacker.id || target.health <= 0 || room.clearTriggered) {
        return emitProtocolError(socket, "INVALID_HIT");
      }
      target.health = Math.max(0, target.health - hit.amount);
      io.to(room.id).emit("combat:damage", {
        targetId: target.id,
        attackerId: attacker.id,
        amount: hit.amount,
        head: hit.head,
        ranked: false
      });
      if (target.health <= 0) {
        attacker.kills += 1;
        io.to(attacker.id).emit("combat:kill", {
          killerId: attacker.id,
          targetId: target.id,
          kills: attacker.kills,
          ranked: false
        });
        if (attacker.kills >= CLEAR_SWEEP_KILL_LIMIT) triggerClear(room, attacker.id);
      }
      io.to(room.id).emit("server:state", snapshot(room));
    });

    socket.on("disconnect", () => {
      leaveCurrentServer(socket);
      rateAllowed.clearSocket(socket.id);
    });
  });

  return {
    httpServer,
    io,
    rooms,
    listen(port = Number(process.env.PORT || 3000), host = "0.0.0.0") {
      return new Promise((resolve, reject) => {
        const onError = (error) => reject(error);
        httpServer.once("error", onError);
        httpServer.listen(port, host, () => {
          httpServer.off("error", onError);
          resolve(httpServer.address());
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        io.close(() => resolve());
      });
    }
  };
}
