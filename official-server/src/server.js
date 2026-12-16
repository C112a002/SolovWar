import { createMultiplayerServer, parseAllowedOrigins } from "./app.js";
import { createWorkerAuthenticator } from "./worker-auth.js";

const server = createMultiplayerServer({
  authenticate: createWorkerAuthenticator(),
  allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS)
});
const port = Number(process.env.PORT || 3000);

server.listen(port, "0.0.0.0").then(() => {
  console.info(`SolovWar staging Socket.IO server listening on port ${port}`);
}).catch(() => {
  console.error("SolovWar staging server failed to start");
  process.exitCode = 1;
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await server.close();
  } finally {
    process.exit(0);
  }
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
