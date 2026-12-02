// PiRC extension-launcher 0.4.0. Third-party code in this file: @bufbuild/protobuf@2.16.0, libsodium-sumo@0.8.4, libsodium-wrappers-sumo@0.8.4, uqr@0.1.3, ws@8.22.0; see NOTICE.
import { createRequire as __pircCreateRequire } from "node:module";
const require = __pircCreateRequire(import.meta.url);

// extension/src/config.ts
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";
function configDir() {
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "pirc");
}
function configPath() {
  return process.env.PIRC_CONFIG || join(configDir(), "host.json");
}

// extension/src/copies.ts
import { dirname as dirname2 } from "node:path";
import { fileURLToPath } from "node:url";
function packageRoot(moduleURL) {
  return dirname2(fileURLToPath(new URL("./x", moduleURL)));
}
function installOf(root) {
  const git = /\/git\/([^/]+\/.+)$/.exec(root);
  if (git) return `git:${git[1]}`;
  const npm = /\/node_modules\/((?:@[^/]+\/)?[^/]+)$/.exec(root);
  if (npm) return `npm:${npm[1]}`;
  return root;
}

// extension/src/launcher.ts
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname as dirname3, join as join2 } from "node:path";
var LAUNCHER_FLAG = "pirc-launcher";
var TMUX_SESSION = "pirc";
var LAUNCHER_WINDOW = "launcher";
var SUPERVISE_MS = 15e3;
var RELEASE_CHECK_MS = 6 * 60 * 60 * 1e3;
var DAY_MS = 24 * 60 * 60 * 1e3;
var LABEL = "dev.pirc.launcher";
var UNIT = "pirc-launcher.service";
var exec = (cmd, args, env = process.env) => new Promise((resolve, reject) => {
  execFile(cmd, args, { env, timeout: 12e4, encoding: "utf8" }, (err, out, stderr) => err ? reject(new Error(`${cmd} ${args[0] ?? ""}: ${(stderr || err.message).trim()}`)) : resolve(out));
});
function settingsPath(config) {
  return join2(dirname3(config), "launcher.json");
}
function readSettings(config) {
  try {
    return JSON.parse(readFileSync(settingsPath(config), "utf8"));
  } catch {
    return void 0;
  }
}
function writeSettings(config, s) {
  mkdirSync(dirname3(config), { recursive: true, mode: 448 });
  writeFileSync(settingsPath(config), `${JSON.stringify(s, null, 2)}
`, { mode: 384 });
}
function keptEnv(env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (v !== void 0 && /^(PI|PIRC)_/.test(k) && !["PIRC_TOKEN", "PIRC_LAUNCH", "PI_CODING_AGENT"].includes(k)) out[k] = v;
  }
  return out;
}
function launcherArgs(s) {
  return [...s.pi, "--no-session", `--${LAUNCHER_FLAG}`];
}
async function ensureLauncher(s, run = exec, env = process.env) {
  const e = { ...env, ...s.env, PATH: s.path };
  delete e.TMUX;
  delete e.TMUX_PANE;
  const home = env.HOME || homedir2();
  const target = `=${TMUX_SESSION}`;
  let windows;
  try {
    windows = (await run("tmux", ["list-windows", "-t", target, "-F", "#{window_name}"], e)).split("\n");
  } catch {
    windows = void 0;
  }
  if (windows?.includes(LAUNCHER_WINDOW)) return "running";
  const command = [...Object.entries(s.env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), "--", ...launcherArgs(s)];
  if (windows === void 0) await run("tmux", ["new-session", "-d", "-s", TMUX_SESSION, "-n", LAUNCHER_WINDOW, "-c", home, ...command], e);
  else await run("tmux", ["new-window", "-d", "-t", `${target}:`, "-n", LAUNCHER_WINDOW, "-c", home, ...command], e);
  return "started";
}
function updateDue(s, now = Date.now()) {
  return s.autoUpdate && (s.updatedAt === void 0 || now - s.updatedAt >= DAY_MS);
}
function launchdPlist(command, env, log) {
  const x = (v) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const args = command.map((a) => `    <string>${x(a)}</string>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env).map(([k, v]) => `    <key>${x(k)}</key>
    <string>${x(v)}</string>`).join("\n")}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>AbandonProcessGroup</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${x(log)}</string>
  <key>StandardErrorPath</key>
  <string>${x(log)}</string>
</dict>
</plist>
`;
}
function systemdUnit(command, env) {
  const q = (v) => `"${v.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%")}"`;
  return `[Unit]
Description=PiRC: starts pi agents for clients

[Service]
ExecStart=${command.map(q).join(" ")}
${Object.entries(env).map(([k, v]) => `Environment=${q(`${k}=${v}`)}`).join("\n")}
Restart=always
RestartSec=10
KillMode=process

[Install]
WantedBy=default.target
`;
}
function serviceFile(platform = process.platform, home = homedir2()) {
  return platform === "darwin" ? join2(home, "Library", "LaunchAgents", `${LABEL}.plist`) : join2(home, ".config", "systemd", "user", UNIT);
}
function superviseCommand(root, node = process.execPath) {
  const bundle = join2(root, "launcher.js");
  if (existsSync(bundle)) return [node, bundle, "run"];
  return [node, "--experimental-transform-types", "--no-warnings", join2(root, "launcher-cli.ts"), "run"];
}
async function enable(o) {
  const run = o.run ?? exec;
  const platform = o.platform ?? process.platform;
  const home = o.home ?? homedir2();
  writeSettings(o.config, o.settings);
  const command = superviseCommand(o.root);
  const file = serviceFile(platform, home);
  mkdirSync(dirname3(file), { recursive: true });
  const updates = o.settings.autoUpdate ? "PiRC updates itself daily" : "you update it with pi update";
  if (platform === "darwin") {
    const domain = `gui/${o.uid ?? process.getuid?.() ?? 0}`;
    await run("launchctl", ["bootout", `${domain}/${LABEL}`]).catch(() => "");
    writeFileSync(file, launchdPlist(command, { PATH: o.settings.path, ...o.settings.env }, join2(home, "Library", "Logs", "pirc-launcher.log")));
    await run("launchctl", ["bootstrap", domain, file]);
    return `pirc: this computer now starts agents for your devices, in tmux session "${TMUX_SESSION}" (${updates}); /pirc launcher off stops it`;
  }
  writeFileSync(file, systemdUnit(command, { PATH: o.settings.path, ...o.settings.env }));
  await run("systemctl", ["--user", "daemon-reload"]);
  await run("systemctl", ["--user", "enable", UNIT]);
  await run("systemctl", ["--user", "restart", UNIT]);
  return `pirc: this computer now starts agents for your devices, in tmux session "${TMUX_SESSION}" (${updates}); it runs while you are logged in, unless loginctl enable-linger is on; /pirc launcher off stops it`;
}
async function disable(o) {
  const run = o.run ?? exec;
  const platform = o.platform ?? process.platform;
  const file = serviceFile(platform, o.home ?? homedir2());
  if (platform === "darwin") await run("launchctl", ["bootout", `gui/${o.uid ?? process.getuid?.() ?? 0}/${LABEL}`]).catch(() => "");
  else {
    await run("systemctl", ["--user", "disable", "--now", UNIT]).catch(() => "");
    rmSync(file, { force: true });
    await run("systemctl", ["--user", "daemon-reload"]).catch(() => "");
  }
  rmSync(file, { force: true });
  rmSync(settingsPath(o.config), { force: true });
  const e = { ...process.env };
  delete e.TMUX;
  delete e.TMUX_PANE;
  await run("tmux", ["kill-window", "-t", `=${TMUX_SESSION}:=${LAUNCHER_WINDOW}`], e).catch(() => "");
  return "pirc: this computer no longer starts agents for your devices; the agents it started go on";
}
function enabled(config, platform = process.platform, home = homedir2()) {
  return existsSync(serviceFile(platform, home)) && readSettings(config) !== void 0;
}

// extension/src/launcher-cli.ts
var USAGE = "usage: node launcher.js run | enable [--auto-update] | disable | status";
async function supervise() {
  const config = configPath();
  for (; ; ) {
    const s = readSettings(config);
    if (!s) throw new Error(`not enabled: no ${config.replace(/host\.json$/, "launcher.json")}`);
    try {
      if (updateDue(s)) {
        await exec(s.pi[0], [...s.pi.slice(1), "update", s.source], { ...process.env, PATH: s.path });
        writeSettings(config, { ...s, updatedAt: Date.now() });
        console.log(`updated ${s.source}`);
      }
    } catch (e) {
      writeSettings(config, { ...s, updatedAt: Date.now() });
      console.error(e.message);
    }
    try {
      if (await ensureLauncher(s) === "started") console.log("started the launcher");
    } catch (e) {
      console.error(e.message);
    }
    await new Promise((r) => setTimeout(r, SUPERVISE_MS));
  }
}
async function main(args) {
  const [sub, ...rest] = args;
  const config = configPath();
  switch (sub) {
    case "run":
      return void await supervise();
    case "enable": {
      if (rest.some((a) => a !== "--auto-update")) throw new Error(USAGE);
      const root = packageRoot(import.meta.url);
      console.log(await enable({ config, root, settings: { pi: ["pi"], path: process.env.PATH ?? "/usr/bin:/bin", env: keptEnv(process.env), source: installOf(root), autoUpdate: rest.includes("--auto-update") } }));
      return;
    }
    case "disable":
      console.log(await disable({ config }));
      return;
    case "status":
      console.log(enabled(config) ? "on" : "off");
      return;
    default:
      throw new Error(USAGE);
  }
}
main(process.argv.slice(2)).catch((e) => {
  console.error(`pirc launcher: ${e.message}`);
  process.exit(1);
});
