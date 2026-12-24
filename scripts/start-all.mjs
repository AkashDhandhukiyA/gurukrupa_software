import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const webDir = path.join(rootDir, 'apps', 'web');
const waDir = path.join(rootDir, 'apps', 'whatsapp');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

// Colors for single-terminal prefixed logs
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const COLORS = {
  SYSTEM: '\x1b[35m',
  WHATSAPP: '\x1b[32m',
  WORKER: '\x1b[33m',
  WEB: '\x1b[36m',
};

function log(tag, text) {
  const color = COLORS[tag] || '';
  const prefix = `${color}${BOLD}[${tag.padEnd(8)}]${RESET}`;
  for (const line of String(text).split(/\r?\n/)) {
    if (line.trim().length > 0) {
      console.log(`${prefix} ${line}`);
    }
  }
}

function ensureEnvFile(dir, exampleName, targetName) {
  const target = path.join(dir, targetName);
  const example = path.join(dir, exampleName);
  if (!fs.existsSync(target) && fs.existsSync(example)) {
    fs.copyFileSync(example, target);
    log('SYSTEM', `Created ${path.relative(rootDir, target)} from ${exampleName}`);
  }
}

function runSync(cmd, args, cwd, label) {
  log('SYSTEM', label);
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.status !== 0) {
    log('SYSTEM', `Failed (exit code ${res.status}). Stopping.`);
    process.exit(res.status || 1);
  }
}

// 1. Auto-create missing env files
ensureEnvFile(webDir, '.dev.vars.example', '.dev.vars');
ensureEnvFile(waDir, '.env.example', '.env');

// 1b. Auto-upgrade Baileys from 6.x to 7.x if still on old version (fixes bad-request)
try {
  const baileysPkgPath = path.join(waDir, 'node_modules', '@whiskeysockets', 'baileys', 'package.json');
  const needsInstall = !fs.existsSync(baileysPkgPath);
  let installedVer = 'missing';
  if (!needsInstall) {
    const pkg = JSON.parse(fs.readFileSync(baileysPkgPath, 'utf8'));
    installedVer = pkg.version || '0.0.0';
  }
  const major = Number.parseInt(String(installedVer).split('.')[0], 10);
  if (needsInstall || !Number.isFinite(major) || major < 7) {
    runSync(
      npmCmd,
      ['install'],
      waDir,
      `Upgrading @whiskeysockets/baileys (${installedVer} -> 7.x) to fix WhatsApp bad-request...`
    );
  } else {
    log('SYSTEM', `@whiskeysockets/baileys v${installedVer} ready.`);
  }
} catch (err) {
  log('SYSTEM', `Warning: could not verify Baileys version (${err?.message || err}).`);
}

// 2. Ensure dist/ exists so Wrangler static assets never fail
if (!fs.existsSync(path.join(webDir, 'dist', 'index.html'))) {
  runSync(npmCmd, ['run', 'build'], webDir, 'Building web assets (first-time setup)...');
}

// 3. Ensure local D1 tables exist if local state folder is missing
const d1StateDir = path.join(webDir, '.wrangler', 'state', 'v3', 'd1');
if (!fs.existsSync(d1StateDir)) {
  runSync(npmCmd, ['run', 'db:migrate:local'], webDir, 'Initializing local Cloudflare D1 schema...');
  runSync(npmCmd, ['run', 'db:seed:local'], webDir, 'Seeding sample products into D1...');
}

const children = [];
let shuttingDown = false;
let openedBrowser = false;

function getLocalWifiIp() {
  try {
    const nets = os.networkInterfaces();
    for (const [name, addrs] of Object.entries(nets)) {
      if (!addrs || /vethernet|loopback|vmware|virtualbox/i.test(name)) continue;
      for (const addr of addrs) {
        if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
          return addr.address;
        }
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function openBrowserOnce(url) {
  if (openedBrowser) return;
  openedBrowser = true;
  setTimeout(() => {
    try {
      if (isWin) {
        spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'darwin') {
        spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
      }
    } catch {
      // Ignore if browser auto-open is unavailable
    }
  }, 1500);
}

function startService(name, args, cwd) {
  const child = spawn(npmCmd, args, {
    cwd,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
  });

  children.push({ name, child });

  const rlOut = readline.createInterface({ input: child.stdout });
  rlOut.on('line', (line) => {
    log(name, line);
    const plain = line.replace(/\x1b\[[0-9;]*m/g, '');
    if (name === 'WEB' && plain.includes('http://localhost:5173')) {
      const lanIp = getLocalWifiIp();
      log('SYSTEM', 'All services launched! Opening http://localhost:5173 ...');
      if (lanIp) {
        log('SYSTEM', `Mobile Phone URL (same Wi-Fi): http://${lanIp}:5173`);
      }
      openBrowserOnce('http://localhost:5173');
    }
  });

  const rlErr = readline.createInterface({ input: child.stderr });
  rlErr.on('line', (line) => {
    log(name, line);
  });

  child.on('exit', (code) => {
    if (!shuttingDown) {
      log('SYSTEM', `${name} exited (code ${code ?? 'unknown'}).`);
    }
  });
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log('SYSTEM', 'Shutting down all services...');

  for (const { child } of children) {
    if (!child.pid) continue;
    try {
      if (isWin) {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // already exited
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

log('SYSTEM', 'Starting Gurukrupa (Baileys WhatsApp + Cloudflare Worker D1/R2 + Web UI) in ONE terminal...');
log('SYSTEM', 'Press Ctrl+C anytime to stop all 3 services together.\n');

startService('WHATSAPP', ['start'], waDir);
startService('WORKER', ['run', 'worker:serve'], webDir);
startService('WEB', ['run', 'dev'], webDir);
