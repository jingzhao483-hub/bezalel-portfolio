#!/usr/bin/env node
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, chmodSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = resolve(root, 'data');
mkdirSync(dataDir, { recursive: true });

const port = Number(process.env.PORT || 4177);
const pidFile = resolve(dataDir, 'keepalive.pid');
const logFile = resolve(dataDir, 'server.log');
const publicUrlFile = resolve(dataDir, 'public-url.txt');
const sshKeyFile = resolve(dataDir, 'tunnel_ed25519');
const nodeBin = existsSync('/usr/local/bin/node') ? '/usr/local/bin/node' : process.execPath;

function isProcessAlive(pid) {
  if (!pid || Number.isNaN(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

const forceRestart = process.argv.includes('--restart');
if (process.argv.includes('--daemon') || forceRestart) {
  if (forceRestart) {
    try {
      const kpids = execFileSync('/usr/bin/pgrep', ['-f', 'Bezalel/scripts/keepalive.mjs'], { encoding: 'utf8' })
        .split(/\s+/)
        .map(Number)
        .filter((p) => p && p !== process.pid);
      for (const p of kpids) {
        try { process.kill(p, 'SIGTERM'); } catch {}
      }
    } catch {}
    try {
      const pids = execFileSync('/usr/sbin/lsof', ['-ti', `TCP:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' })
        .split(/\s+/)
        .map(Number)
        .filter((p) => p && p !== process.pid);
      for (const p of pids) {
        try { process.kill(p, 'SIGTERM'); } catch {}
      }
    } catch {}
  } else if (existsSync(pidFile)) {
    const oldPid = Number(readFileSync(pidFile, 'utf8').trim());
    if (oldPid && oldPid !== process.pid && isProcessAlive(oldPid)) {
      console.log(`Keepalive supervisor already running (PID ${oldPid}).`);
      process.exit(0);
    }
  }
  const child = spawn(nodeBin, [fileURLToPath(import.meta.url)], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(port) },
  });
  child.unref();
  console.log(`Started detached keepalive supervisor (PID ${child.pid}).`);
  process.exit(0);
}

writeFileSync(pidFile, String(process.pid) + '\n', 'utf8');

function log(msg) {
  try {
    appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch {}
}

if (!existsSync(sshKeyFile)) {
  try {
    execFileSync('/usr/bin/ssh-keygen', ['-t', 'ed25519', '-N', '', '-f', sshKeyFile], { stdio: 'ignore' });
  } catch {}
}
try { chmodSync(sshKeyFile, 0o600); } catch {}

let serverChild = null;
let tunnelChild = null;
let stopping = false;

function recordPublicOrigin(origin) {
  const clean = origin.trim().replace(/\/+$/, '');
  try {
    writeFileSync(publicUrlFile, clean + '\n', 'utf8');
    log(`Direct HTTPS URL ready (no interstitial): ${clean}`);
  } catch {}
}

function startServer() {
  if (stopping) return;
  log('Starting server.mjs ...');
  serverChild = spawn(nodeBin, [resolve(root, 'server.mjs')], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: String(port) },
  });
  serverChild.stdout.on('data', (buf) => {
    try { appendFileSync(logFile, buf); } catch {}
  });
  serverChild.stderr.on('data', (buf) => {
    try { appendFileSync(logFile, buf); } catch {}
  });
  serverChild.on('exit', (code, sig) => {
    log(`server.mjs exited (code=${code}, sig=${sig}); restarting in 1s...`);
    serverChild = null;
    if (!stopping) setTimeout(startServer, 1000);
  });
}

function startTunnel(attempt = 1) {
  if (stopping) return;
  const args = [
    '-i', sshKeyFile,
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'ServerAliveInterval=20',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ExitOnForwardFailure=yes',
    '-p', '443',
    '-T',
    '-R', `80:127.0.0.1:${port}`,
    'serveo.net',
  ];
  tunnelChild = spawn('/usr/bin/ssh', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let bufText = '';
  let matched = false;
  const onData = (chunk) => {
    bufText += chunk.toString('utf8');
    if (bufText.length > 8192) bufText = bufText.slice(-4096);
    const m = bufText.match(/https:\/\/[a-z0-9-]+\.serveo[a-z0-9.-]*\.[a-z]+/i);
    if (m && !matched) {
      matched = true;
      recordPublicOrigin(m[0]);
    }
  };
  tunnelChild.stdout.on('data', onData);
  tunnelChild.stderr.on('data', onData);
  tunnelChild.on('exit', (code, sig) => {
    tunnelChild = null;
    if (stopping) return;
    const delay = matched ? 2000 : Math.min(15000, attempt * 3000);
    log(`Direct HTTPS tunnel disconnected (code=${code}, sig=${sig}); reconnecting in ${delay}ms...`);
    setTimeout(() => startTunnel(matched ? 1 : attempt + 1), delay);
  });
}

function shutdown() {
  stopping = true;
  if (tunnelChild) {
    try { tunnelChild.kill('SIGTERM'); } catch {}
  }
  if (serverChild) {
    try { serverChild.kill('SIGTERM'); } catch {}
  }
  try { rmSync(pidFile, { force: true }); } catch {}
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

startServer();
startTunnel();
