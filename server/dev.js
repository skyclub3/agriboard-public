import { spawn } from "node:child_process";
import net from "node:net";

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(700);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("timeout", () => { socket.destroy(); resolve(false); });
    socket.once("error", () => resolve(false));
  });
}

async function main() {
const children = [];
if (await portOpen(8787)) {
  console.log("[agriboard] API already running: http://127.0.0.1:8787");
} else {
  children.push(spawn(process.execPath, ["--use-system-ca", "server/index.js"], { stdio: "inherit" }));
}

if (await portOpen(5175)) {
  console.log("[agriboard] App already running: http://127.0.0.1:5175");
} else {
  const command = process.platform === "win32"
    ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm run dev:app"], { stdio: "inherit" })
    : spawn("npm", ["run", "dev:app"], { stdio: "inherit" });
  children.push(command);
}

if (!children.length) {
  console.log("[agriboard] Both servers are ready. Open http://127.0.0.1:5175");
  process.exit(0);
}

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}

for (const child of children) {
  child.on("error", (error) => { console.error(error.message); stop(1); });
  child.on("exit", (code) => { if (!stopping && code) stop(code); });
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
