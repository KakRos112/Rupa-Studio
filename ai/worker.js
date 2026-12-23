const { spawn } = require("node:child_process");
const fs = require("node:fs"),
  path = require("node:path");
const folder = path.join(process.env.APPDATA, "npm/node_modules/@openai/codex");
const exe = fs.globSync(
  "node_modules/@openai/codex-win32-x64/vendor/*/bin/codex.exe",
  { cwd: folder },
)[0];
const bin = exe ? path.join(folder, exe) : "codex.exe";
const idle = new Map();
function options(settings, picture) {
  const flags = [
    "features.shell_tool=false",
    "features.image_generation=" + picture,
    'web_search="disabled"',
  ];
  if (settings.skipHooks) flags.push("features.hooks=false");
  if (settings.skipMcp)
    flags.push(
      "features.apps=false",
      "features.in_app_local_automation=false",
      "features.in_app_browser=false",
      ...["playwright", "node_repl", "codebase-memory-mcp"].map(
        (name) => "mcp_servers." + name + ".enabled=false",
      ),
    );
  return flags;
}
// One exclusive request per process. A new ephemeral thread isolates each brief.
function acquire(settings, picture) {
  const flags = options(settings, picture),
    key = flags.join("|");
  const cached = idle.get(key);
  if (cached) {
    idle.delete(key);
    clearTimeout(cached.timer);
    return cached;
  }
  const child = spawn(bin, ["app-server", ...flags.flatMap((x) => ["-c", x])], {
    windowsHide: true,
    cwd: process.env.RUPA_DATA || path.resolve(__dirname, "../data"),
  });
  const worker = {
    child,
    send: (obj) => child.stdin.write(JSON.stringify(obj) + "\n"),
    close,
    release,
  };
  function close(error) {
    if (worker.closed) return;
    worker.closed = true;
    if (idle.get(key) === worker) idle.delete(key);
    clearTimeout(worker.timer);
    child.kill();
    worker.fail?.(error || Error("Codex berhenti."));
  }
  function release() {
    worker.fail = worker.receive = null;
    if (worker.closed || !settings.keepAlive || idle.has(key)) return close();
    idle.set(key, worker);
    worker.timer = setTimeout(() => close(), 300000);
    worker.timer.unref();
  }
  child.on("error", close);
  child.stdin.on("error", close);
  child.on("exit", () => close());
  child.stderr.resume();
  require("node:readline")
    .createInterface({ input: child.stdout })
    .on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.method && msg.id != null)
          return worker.send({
            id: msg.id,
            error: { code: -32601, message: "Unavailable" },
          });
        worker.receive?.(msg);
      } catch (e) {
        close(e);
      }
    });
  return worker;
}
module.exports = {
  acquire,
  reset() {
    for (const w of idle.values()) w.close();
  },
};
