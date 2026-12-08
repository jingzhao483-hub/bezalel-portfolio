import { socialLogin } from './social-login.mjs';
import { open } from 'node:fs/promises';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt, scryptSync, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdirSync, rmSync, createReadStream, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const root = dirname(fileURLToPath(import.meta.url));
process.chdir(root);
mkdirSync('data/uploads', { recursive: true });

const secretPath = resolve(root, 'data/secret.key');
let serverSecret = '';
try {
  if (existsSync(secretPath)) {
    serverSecret = readFileSync(secretPath, 'utf8').trim();
  }
} catch {}
if (!serverSecret) {
  serverSecret = randomBytes(32).toString('hex');
  try {
    writeFileSync(secretPath, serverSecret, 'utf8');
  } catch {}
}

const db = new DatabaseSync('data/studio.sqlite');
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users(
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password TEXT,
    name TEXT,
    avatar TEXT DEFAULT '/media/avatar.jpg',
    name_change_month TEXT DEFAULT '',
    name_change_count INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, expires INTEGER);
  CREATE TABLE IF NOT EXISTS documents(user TEXT PRIMARY KEY, json TEXT, version INTEGER DEFAULT 0);
  CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, user TEXT, type TEXT, name TEXT);
  CREATE TABLE IF NOT EXISTS publications(id TEXT PRIMARY KEY, user TEXT, json TEXT);
  CREATE TABLE IF NOT EXISTS quick_codes(code TEXT PRIMARY KEY, user TEXT, expires INTEGER);
`);
try { db.exec("ALTER TABLE users ADD COLUMN avatar TEXT DEFAULT '/media/avatar.jpg'"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN name_change_month TEXT DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN name_change_count INTEGER DEFAULT 0"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN tagline TEXT DEFAULT '独立影像创作者 · 导演 / 摄影 / 剪辑'"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN bio TEXT DEFAULT '用影像记录现场，也记录正在发生的故事。'"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN contact TEXT DEFAULT ''"); } catch {}

function serializeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email || '',
    name: u.name || '石头影像',
    avatar: u.avatar || '/media/avatar.jpg',
    tagline: typeof u.tagline === 'string' ? u.tagline : '独立影像创作者 · 导演 / 摄影 / 剪辑',
    bio: typeof u.bio === 'string' ? u.bio : '用影像记录现场，也记录正在发生的故事。',
    contact: typeof u.contact === 'string' ? u.contact : '',
  };
}

function getOwnerUser() {
  return db.prepare('SELECT * FROM users ORDER BY rowid ASC LIMIT 1').get() || null;
}

function serializePublicOwner(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name || '石头影像',
    avatar: u.avatar || '/media/avatar.jpg',
    tagline: typeof u.tagline === 'string' ? u.tagline : '独立影像创作者 · 导演 / 摄影 / 剪辑',
    bio: typeof u.bio === 'string' ? u.bio : '用影像记录现场，也记录正在发生的故事。',
    contact: typeof u.contact === 'string' ? u.contact : '',
  };
}

const uid = () => randomBytes(18).toString('hex');
const digest = (x) => createHash('sha256').update(x).digest('hex');
const hash = (p) => {
  const salt = uid();
  return salt + ':' + scryptSync(p, salt, 64).toString('hex');
};
const verify = (p, h) => {
  if (!h || typeof h !== 'string' || !h.includes(':')) return false;
  const [s, v] = h.split(':');
  const expected = Buffer.from(v, 'hex');
  const actual = scryptSync(p, s, 64);
  return expected.length === actual.length && timingSafeEqual(actual, expected);
};

function signMediaToken(userId) {
  const sig = createHmac('sha256', serverSecret).update(String(userId)).digest('hex').slice(0, 32);
  return `${userId}.${sig}`;
}

function verifyMediaToken(mt) {
  if (!mt || typeof mt !== 'string' || !mt.includes('.')) return null;
  const [userId, sig] = mt.split('.');
  if (!userId || !sig || sig.length !== 32) return null;
  const expected = createHmac('sha256', serverSecret).update(userId).digest('hex').slice(0, 32);
  try {
    return timingSafeEqual(Buffer.from(sig), Buffer.from(expected)) ? userId : null;
  } catch {
    return null;
  }
}

const SESSION_TTL_MS = 90 * 864e5; // 90-day sliding session for long-term login
const SESSION_MAX_AGE_SEC = 90 * 86400;

function authUser(req) {
  const bearer = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const cookieToken = req.headers.cookie?.match(/(?:^|;\s*)studio=([^;]+)/)?.[1];
  const rawToken = bearer || cookieToken;
  if (!rawToken) return null;
  const tokenHash = digest(rawToken);
  const now = Date.now();
  const row = db
    .prepare('SELECT u.*, s.expires AS session_expires FROM sessions s JOIN users u ON s.user=u.id WHERE s.token=? AND s.expires>?')
    .get(tokenHash, now);
  if (row && row.session_expires - now < 60 * 864e5) {
    try {
      db.prepare('UPDATE sessions SET expires=? WHERE token=?').run(now + SESSION_TTL_MS, tokenHash);
    } catch {}
  }
  return row || null;
}

function issueSession(res, req, userId) {
  const token = uid();
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), userId, Date.now() + SESSION_TTL_MS);
  const isHttps =
    req.headers['x-forwarded-proto'] === 'https' || Boolean(process.env.SECURE_COOKIE);
  res.setHeader(
    'Set-Cookie',
    `studio=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SEC}${isHttps ? '; Secure' : ''}`,
  );
  return token;
}

const send = (res, n, data) => {
  if (res.headersSent || res.writableEnded) {
    if (!res.writableEnded) res.end();
    return;
  }
  res.writeHead(n, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
};

async function body(req, max = 2e6) {
  let size = 0;
  const chunks = [];
  for await (const x of req) {
    size += x.length;
    if (size > max) throw Error('文件过大');
    chunks.push(x);
  }
  return Buffer.concat(chunks);
}

const rates = new Map();
const port = Number(process.env.PORT || 4177);
const webRoot = existsSync(resolve(root, 'dist/client/index.html')) ? resolve(root, 'dist/client') : resolve(root, 'dist');
const desktopRoot = existsSync(resolve(root, 'dist/desktop/desktop.html')) ? resolve(root, 'dist/desktop') : resolve(root, 'dist');
const publicUrlFile = resolve(root, 'data/public-url.txt');

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
};

const extMimeMap = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.3gp': 'video/3gpp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
};

function normalizeUploadMime(rawType, rawName) {
  let t = String(rawType || '').split(';')[0].trim().toLowerCase();
  if (t === 'image/jpg') t = 'image/jpeg';
  if (t === 'audio/x-m4a' || t === 'audio/m4a') t = 'audio/mp4';
  if (t === 'audio/mp3') t = 'audio/mpeg';
  if (t === 'audio/x-wav') t = 'audio/wav';
  if (t === 'video/x-m4v') t = 'video/mp4';
  if (!t || t === 'application/octet-stream') {
    const ext = extname(rawName || '').toLowerCase();
    if (extMimeMap[ext]) t = extMimeMap[ext];
  }
  const allowed = /^(image\/(png|jpeg|webp|gif|avif|heic|heif)|video\/(mp4|webm|quicktime|3gpp)|audio\/(mpeg|wav|ogg|mp4|aac|flac))$/.test(t);
  return allowed ? t : '';
}

function getLanOrigins() {
  const urls = [];
  const nets = networkInterfaces();
  const preferred = ['en0', 'en1', ...Object.keys(nets).filter((k) => k !== 'en0' && k !== 'en1')];
  for (const name of preferred) {
    if (/^(utun|tun|tap|lo|gif|stf|awdl|llw|bridge)/i.test(name)) continue;
    for (const addr of nets[name] || []) {
      if (
        addr.family === 'IPv4' &&
        !addr.internal &&
        !addr.address.startsWith('198.18.') &&
        !addr.address.startsWith('169.254.')
      ) {
        const origin = `http://${addr.address}:${port}`;
        if (!urls.includes(origin)) urls.push(origin);
      }
    }
  }
  return urls;
}

function getPublicOrigin() {
  if (process.env.BEZALEL_PUBLIC_ORIGIN) {
    return process.env.BEZALEL_PUBLIC_ORIGIN.trim().replace(/\/+$/, '');
  }
  try {
    if (existsSync(publicUrlFile)) {
      const val = readFileSync(publicUrlFile, 'utf8').trim();
      if (/^https?:\/\//i.test(val)) return val.replace(/\/+$/, '');
    }
  } catch {}
  return null;
}

function isRealMobileUA(req) {
  const ua = String(req.headers['user-agent'] || '');
  return /Android|iPhone|iPad|iPod|Mobile|MicroMessenger|QQ\//i.test(ua);
}

function pipeStreamSafely(req, res, file, streamOpts) {
  const stream = createReadStream(file, streamOpts);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    if (!res.writableEnded) res.end();
  });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const gzipCache = new Map();
const compressibleExts = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);

function servePage(req, res, url) {
  let path = url.pathname;
  if (path === '/favicon.ico') path = '/ba.svg';

  let decodedPath = path;
  try {
    decodedPath = decodeURIComponent(path);
  } catch {
    return send(res, 400, { error: '路径格式无效' });
  }

  const wantsStandalone =
    (decodedPath === '/' &&
      (url.searchParams.has('public') ||
        url.searchParams.has('quick') ||
        url.searchParams.get('app') === '1' ||
        isRealMobileUA(req))) ||
    (decodedPath === '/index.html' && isRealMobileUA(req) && url.searchParams.get('sim') !== '1');
  const isDesktop = decodedPath === '/desktop.html' || wantsStandalone;
  const base = isDesktop ? desktopRoot : webRoot;
  const relative = isDesktop ? 'desktop.html' : decodedPath === '/' ? 'index.html' : decodedPath.slice(1);

  let file = resolve(base, relative);
  if (file !== base && !file.startsWith(base + sep)) return send(res, 404, { error: '页面不存在' });

  let stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) {
    const fallbackBase = isDesktop ? webRoot : desktopRoot;
    const fallbackRel = decodedPath === '/desktop.html' || wantsStandalone ? 'index.html' : relative;
    const fallback = resolve(fallbackBase, relative.startsWith('assets/') ? relative : fallbackRel);
    if (fallback.startsWith(fallbackBase + sep)) {
      const fbStat = statSync(fallback, { throwIfNoEntry: false });
      if (fbStat?.isFile() && (relative.startsWith('assets/') || relative === 'desktop.html' || !isDesktop)) {
        file = fallback;
        stat = fbStat;
      }
    }
  }

  if (!stat?.isFile()) return send(res, 404, { error: '页面不存在，请先运行 npm run build 构建前端资源' });

  const ext = extname(file).toLowerCase();
  const etag = `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
  const isHtml = ext === '.html';
  const isImmutableAsset = relative.startsWith('assets/');
  const cacheControl = isHtml
    ? 'no-cache'
    : isImmutableAsset
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600';

  if (!isHtml && req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
    return res.end();
  }

  const acceptsGzip = /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
  if (acceptsGzip && compressibleExts.has(ext) && stat.size >= 1024 && stat.size <= 5_000_000) {
    const cacheKey = `${file}:${stat.mtimeMs}`;
    let gz = gzipCache.get(cacheKey);
    if (!gz) {
      gz = gzipSync(readFileSync(file), { level: 6 });
      if (gzipCache.size > 64) gzipCache.clear();
      gzipCache.set(cacheKey, gz);
    }
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Content-Encoding': 'gzip',
      'Content-Length': gz.length,
      Vary: 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': cacheControl,
      ETag: etag,
    });
    if (req.method === 'HEAD') return res.end();
    return res.end(gz);
  }

  res.writeHead(200, {
    'Content-Type': types[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cacheControl,
    ETag: etag,
  });
  if (req.method === 'HEAD') return res.end();
  pipeStreamSafely(req, res, file);
}

function isLoopbackHost(host) {
  const h = String(host || '').replace(/:\d+$/, '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h === '::1';
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin || origin === 'null') return;
  try {
    const o = new URL(origin);
    const pubOrigin = getPublicOrigin();
    const isAllowed =
      isLoopbackHost(o.hostname) ||
      o.hostname === 'servicewechat.com' ||
      o.hostname.endsWith('.vercel.app') ||
      o.hostname.endsWith('.lhr.life') ||
      o.hostname.endsWith('.serveousercontent.com') ||
      o.hostname.endsWith('.serveo.net') ||
      o.hostname.endsWith('.pinggy.io') ||
      o.hostname.endsWith('.pinggy.link') ||
      (pubOrigin && origin === pubOrigin);
    if (isAllowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-File-Name, Authorization, X-Pinggy-No-Screen');
      res.setHeader('Vary', 'Origin');
    }
  } catch {}
}

function sameOrigin(req) {
  // Explicit Bearer token cannot be attached automatically by cross-site CSRF
  if (/^Bearer\s+\S+/i.test(req.headers.authorization || '')) return true;
  const originHeader = req.headers.origin;
  if (!originHeader || originHeader === 'null') return true;
  try {
    const parsedOrigin = new URL(originHeader);
    const originHost = parsedOrigin.host;
    if (parsedOrigin.hostname === 'servicewechat.com') return true;
    if (isLoopbackHost(parsedOrigin.hostname) && isLoopbackHost(req.headers.host)) return true;
    const pubOrigin = getPublicOrigin();
    if (pubOrigin && new URL(pubOrigin).host === originHost) return true;
    if (
      parsedOrigin.hostname.endsWith('.vercel.app') ||
      parsedOrigin.hostname.endsWith('.lhr.life') ||
      parsedOrigin.hostname.endsWith('.serveousercontent.com') ||
      parsedOrigin.hostname.endsWith('.serveo.net') ||
      parsedOrigin.hostname.endsWith('.pinggy.io') ||
      parsedOrigin.hostname.endsWith('.pinggy.link')
    ) {
      return true;
    }
    const allowedHosts = [req.headers.host, req.headers['x-forwarded-host']]
      .filter(Boolean)
      .flatMap((h) => String(h).split(',').map((s) => s.trim()));
    return allowedHosts.includes(originHost);
  } catch {
    return false;
  }
}

function inlineSmallImageIfHttp(urlStr) {
  if (!urlStr || !urlStr.startsWith('/api/file/')) return null;
  const id = urlStr.split('/').pop()?.split('?')[0] || '';
  if (!/^[a-f0-9]+$/i.test(id)) return null;
  const f = db.prepare('SELECT type FROM files WHERE id=?').get(id);
  if (!f || !f.type?.startsWith('image/')) return null;
  const filePath = join(root, 'data/uploads', id);
  const st = statSync(filePath, { throwIfNoEntry: false });
  if (!st?.isFile() || st.size > 1_500_000) return null;
  try {
    return `data:${f.type};base64,${readFileSync(filePath).toString('base64')}`;
  } catch {
    return null;
  }
}

function decorateMediaUrl(urlStr, baseOrigin, mt) {
  if (!urlStr) return '';
  let out = urlStr;
  if (out.startsWith('/api/file/') && mt && !out.includes('mt=')) {
    out += (out.includes('?') ? '&' : '?') + 'mt=' + encodeURIComponent(mt);
  }
  if (baseOrigin && out.startsWith('/')) {
    out = baseOrigin + out;
  }
  return out;
}

const handleSocial = socialLogin(db, digest);

http.createServer(async (req, res) => {
  try {
    const hostHeader = req.headers.host || `localhost:${port}`;
    const url = new URL(req.url || '/', 'http://' + hostHeader);
    const path = url.pathname;

    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }

    if (!path.startsWith('/api/')) return servePage(req, res, url);
    if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req)) {
      return send(res, 403, { error: '请求来源不匹配' });
    }
    if (path.startsWith('/api/social/')) return await handleSocial(req, res, url);

    const user = authUser(req);
    const owner = getOwnerUser();
    const isOwner = Boolean(user && (!owner || user.id === owner.id));
    const lanOrigins = getLanOrigins();
    const publicOrigin = getPublicOrigin();
    const mpSchemeConfigured = Boolean(process.env.WECHAT_MP_APP_ID && process.env.WECHAT_MP_APP_SECRET);

    if (path === '/api/session') {
      let showcaseData = { works: [], projects: [], resources: [] };
      let showcaseVersion = 0;
      if (owner) {
        const docRow = db.prepare('SELECT json, version FROM documents WHERE user=?').get(owner.id);
        if (docRow) {
          const parsed = JSON.parse(docRow.json);
          showcaseVersion = docRow.version ?? 0;
          showcaseData = {
            works: Array.isArray(parsed.works) ? parsed.works : [],
            projects: Array.isArray(parsed.projects) ? parsed.projects : [],
            resources: isOwner && Array.isArray(parsed.resources) ? parsed.resources : [],
          };
        }
      }
      return send(res, 200, {
        user: isOwner ? serializeUser(user) : null,
        isOwner,
        owner: serializePublicOwner(owner),
        data: showcaseData,
        version: showcaseVersion,
        mediaToken: isOwner && user ? signMediaToken(user.id) : null,
        publicOrigin,
        lanOrigin: lanOrigins[0] || null,
        mpSchemeConfigured,
      });
    }

    if (path === '/api/showcase' && req.method === 'GET') {
      if (!owner) {
        return send(res, 200, {
          owner: null,
          data: { works: [], projects: [], resources: [] },
          version: 0,
        });
      }
      const docRow = db.prepare('SELECT json, version FROM documents WHERE user=?').get(owner.id);
      const parsed = docRow ? JSON.parse(docRow.json) : { works: [], projects: [], resources: [] };
      return send(res, 200, {
        owner: serializePublicOwner(owner),
        data: {
          works: Array.isArray(parsed.works) ? parsed.works : [],
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          resources: [],
        },
        version: docRow?.version ?? 0,
      });
    }

    // Mini Program & Cross-Platform One-Tap Login Code Endpoints
    if (path === '/api/mp/quick-code' && req.method === 'POST') {
      if (!isOwner || !user) return send(res, 401, { error: '请先在当前设备以主理人身份登录' });
      db.prepare('DELETE FROM quick_codes WHERE expires < ?').run(Date.now());
      let code = '';
      for (let i = 0; i < 5; i++) {
        code = String(randomInt(100000, 999999));
        if (!db.prepare('SELECT 1 FROM quick_codes WHERE code=?').get(code)) break;
      }
      const expiresAt = Date.now() + 15 * 60 * 1000;
      db.prepare('INSERT OR REPLACE INTO quick_codes VALUES(?,?,?)').run(code, user.id, expiresAt);
      const preferredBase = publicOrigin || lanOrigins[0] || `http://127.0.0.1:${port}`;
      const magicUrl = `${preferredBase}/desktop.html?quick=${code}`;
      return send(res, 200, { code, expiresAt, magicUrl, publicOrigin, lanOrigin: lanOrigins[0] || null });
    }

    if (path === '/api/mp/code-login' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString() || '{}');
      const code = String(b.code || '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(code)) return send(res, 400, { error: '请输入6位数字跨端登录码' });
      const row = db.prepare('SELECT * FROM quick_codes WHERE code=? AND expires>?').get(code, Date.now());
      if (!row) return send(res, 401, { error: '登录码无效或已过期，请在电脑端重新打开获取' });
      const u = db.prepare('SELECT * FROM users WHERE id=?').get(row.user);
      if (!u) return send(res, 401, { error: '关联账户不存在' });
      const token = issueSession(res, req, u.id);
      return send(res, 200, {
        token,
        mediaToken: signMediaToken(u.id),
        user: serializeUser(u),
        publicOrigin,
        lanOrigin: lanOrigins[0] || null,
      });
    }

    if (path === '/api/mp/bootstrap' && req.method === 'GET') {
      const reqProto = req.headers['x-forwarded-proto'] || 'http';
      const reqBase = publicOrigin || `${reqProto}://${hostHeader}`;
      const targetUser = isOwner && user ? user : owner;
      if (targetUser) {
        const mt = isOwner ? signMediaToken(targetUser.id) : null;
        const docRow = db.prepare('SELECT json, version FROM documents WHERE user=?').get(targetUser.id);
        const doc = docRow ? JSON.parse(docRow.json) : { works: [], projects: [], resources: [] };
        const works = (doc.works || []).map((w) => {
          const rawCover = w.cover || (w.type?.startsWith('image/') ? w.media : '');
          const inlined = inlineSmallImageIfHttp(rawCover);
          const rawItems = Array.isArray(w.items) && w.items.length
            ? w.items
            : w.media
              ? [{ url: w.media, type: w.type || 'image/jpeg', cover: w.cover || '' }]
              : [];
          const items = rawItems.map((it) => {
            const itCoverRaw = it.cover || (it.type?.startsWith('image/') ? it.url : '');
            const itImgInlined = it.type?.startsWith('image/')
              ? inlineSmallImageIfHttp(it.url)
              : inlineSmallImageIfHttp(itCoverRaw);
            return {
              ...it,
              mediaUrl: (it.type?.startsWith('image/') && itImgInlined) || decorateMediaUrl(it.url, reqBase, mt),
              coverUrl: itImgInlined || decorateMediaUrl(itCoverRaw, reqBase, mt),
            };
          });
          return {
            ...w,
            items,
            coverUrl: inlined || decorateMediaUrl(rawCover, reqBase, mt),
            mediaUrl: decorateMediaUrl(w.media, reqBase, mt),
          };
        });
        const projects = (doc.projects || []).map((p) => {
          const inlined = inlineSmallImageIfHttp(p.cover);
          return {
            ...p,
            coverUrl: inlined || decorateMediaUrl(p.cover, reqBase, mt),
          };
        });
        const avatarInlined = inlineSmallImageIfHttp(targetUser.avatar);
        const serialized = isOwner ? serializeUser(targetUser) : serializePublicOwner(targetUser);
        return send(res, 200, {
          authenticated: isOwner,
          user: {
            ...serialized,
            avatarUrl: avatarInlined || decorateMediaUrl(targetUser.avatar || '/media/avatar.jpg', reqBase, mt),
          },
          works,
          projects,
          version: docRow?.version ?? 0,
        });
      }
      return send(res, 200, {
        authenticated: false,
        user: null,
        works: [],
        projects: [],
        version: 0,
      });
    }

    if (path.startsWith('/api/mp/work/') && req.method === 'GET') {
      const workKey = decodeURIComponent(path.slice('/api/mp/work/'.length));
      const reqProto = req.headers['x-forwarded-proto'] || 'http';
      const reqBase = publicOrigin || `${reqProto}://${hostHeader}`;
      const targetUser = isOwner && user ? user : owner;
      if (targetUser) {
        const mt = isOwner ? signMediaToken(targetUser.id) : null;
        const docRow = db.prepare('SELECT json FROM documents WHERE user=?').get(targetUser.id);
        const doc = docRow ? JSON.parse(docRow.json) : { works: [] };
        const found = (doc.works || []).find((w) => w.id === workKey);
        if (found) {
          const rawItems = Array.isArray(found.items) && found.items.length
            ? found.items
            : found.media
              ? [{ url: found.media, type: found.type || 'image/jpeg', cover: found.cover || '' }]
              : [];
          const items = rawItems.map((it) => {
            const itCoverRaw = it.cover || (it.type?.startsWith('image/') ? it.url : '');
            const itImgInlined = it.type?.startsWith('image/')
              ? inlineSmallImageIfHttp(it.url)
              : inlineSmallImageIfHttp(itCoverRaw);
            return {
              ...it,
              mediaUrl: (it.type?.startsWith('image/') && itImgInlined) || decorateMediaUrl(it.url, reqBase, mt),
              coverUrl: itImgInlined || decorateMediaUrl(itCoverRaw, reqBase, mt),
            };
          });
          return send(res, 200, {
            work: {
              ...found,
              items,
              author: targetUser.name,
              coverUrl: decorateMediaUrl(found.cover || (found.type?.startsWith('image/') ? found.media : ''), reqBase, mt),
              mediaUrl: decorateMediaUrl(found.media, reqBase, mt),
              shareWebUrl: found.published ? reqBase + found.published : `${reqBase}/desktop.html?work=${encodeURIComponent(found.id)}`,
            },
          });
        }
      }
      // Check published works by full publication id or work suffix
      const pubRow =
        db.prepare('SELECT id, json FROM publications WHERE id=?').get(workKey) ||
        db.prepare('SELECT id, json FROM publications WHERE id LIKE ? LIMIT 1').get('%-' + workKey);
      if (pubRow) {
        const w = JSON.parse(pubRow.json);
        return send(res, 200, {
          work: {
            ...w,
            publicId: pubRow.id,
            coverUrl: decorateMediaUrl(w.cover || (w.type?.startsWith('image/') ? w.media : ''), reqBase, null),
            mediaUrl: decorateMediaUrl(w.media, reqBase, null),
            shareWebUrl: reqBase + '/desktop.html?public=' + encodeURIComponent(pubRow.id),
          },
        });
      }
      return send(res, 404, { error: '未找到该作品' });
    }

    if (path === '/api/mp/wechat-login' && req.method === 'POST') {
      return send(res, 403, { error: '此小程序为主理人专属个人空间，访客无需登录即可浏览全部作品；主理人请使用6位同步码或密码验证' });
    }

    if (path === '/api/mp/scheme' && req.method === 'POST') {
      const mpAppId = process.env.WECHAT_MP_APP_ID;
      const mpSecret = process.env.WECHAT_MP_APP_SECRET;
      if (!mpAppId || !mpSecret) {
        return send(res, 200, {
          configured: false,
          message: '当前未配置正式上线的小程序 AppID/AppSecret，可直接通过微信扫一扫或 Safari 添加到主屏幕全屏打开，或在微信开发者工具运行 miniprogram 目录预览。',
        });
      }
      const b = JSON.parse((await body(req)).toString() || '{}');
      const tokenRes = await fetch(
        `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(mpAppId)}&secret=${encodeURIComponent(mpSecret)}`,
      ).then((r) => r.json());
      if (!tokenRes.access_token) {
        return send(res, 502, { error: '获取微信小程序凭据失败，请检查 AppID 与 AppSecret' });
      }
      const schemeRes = await fetch(
        `https://api.weixin.qq.com/wxa/generatescheme?access_token=${encodeURIComponent(tokenRes.access_token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jump_wxa: {
              path: b.path || '/pages/studio/index',
              query: b.query || '',
              env_version: b.envVersion || 'release',
            },
          }),
        },
      ).then((r) => r.json());
      if (!schemeRes.openlink) {
        return send(res, 502, { error: schemeRes.errmsg || '生成小程序跳转链接失败' });
      }
      return send(res, 200, { configured: true, openlink: schemeRes.openlink });
    }

    if (path === '/api/register' || path === '/api/login') {
      if (req.method !== 'POST') return send(res, 405, { error: '请求方式不支持' });
      const ip = req.socket.remoteAddress || 'local';
      const rate = rates.get(ip) || { n: 0, t: Date.now() };
      if (Date.now() - rate.t > 600000) {
        rate.n = 0;
        rate.t = Date.now();
      }
      rate.n++;
      rates.set(ip, rate);
      if (rate.n > 60) return send(res, 429, { error: '尝试过多，请稍后再试' });

      const b = JSON.parse((await body(req)).toString() || '{}');
      const email = String(b.email || '').trim().toLowerCase();
      const password = String(b.password || '');
      if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8 || password.length > 128) {
        return send(res, 400, { error: '请输入有效邮箱和至少8位密码' });
      }

      let u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
      if (path === '/api/register') {
        if (owner) {
          return send(res, 403, { error: '此站点为主理人专属个人空间，不开放外部账号注册' });
        }
        if (u) return send(res, 409, { error: '该邮箱已注册，请直接登录' });
        u = {
          id: uid(),
          email,
          name: String(b.name?.trim() || '石头影像').slice(0, 40),
          avatar: '/media/avatar.jpg',
        };
        db.prepare('INSERT INTO users(id,email,password,name,avatar) VALUES(?,?,?,?,?)').run(
          u.id,
          email,
          hash(password),
          u.name,
          u.avatar,
        );
      } else {
        if (!u || (owner && u.id !== owner.id)) return send(res, 401, { error: '主理人邮箱或密码不正确，请检查后重试' });
        if (!verify(password, u.password)) return send(res, 401, { error: '密码不正确，请检查后重试' });
      }

      const token = issueSession(res, req, u.id);
      return send(res, 200, {
        token,
        mediaToken: signMediaToken(u.id),
        user: serializeUser(u),
        publicOrigin,
        lanOrigin: lanOrigins[0] || null,
      });
    }

    if (path === '/api/logout') {
      const bearer = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
      const cookieToken = req.headers.cookie?.match(/(?:^|;\s*)studio=([^;]+)/)?.[1];
      for (const tok of [bearer, cookieToken]) {
        if (tok) db.prepare('DELETE FROM sessions WHERE token=?').run(digest(tok));
      }
      res.setHeader('Set-Cookie', 'studio=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
      return send(res, 200, { ok: true });
    }

    if (path.startsWith('/api/public/')) {
      const pubId = decodeURIComponent(path.slice('/api/public/'.length));
      const p = db.prepare('SELECT json FROM publications WHERE id=?').get(pubId);
      return send(res, p ? 200 : 404, p ? JSON.parse(p.json) : { error: '作品未公开或已撤回' });
    }

    if (path.startsWith('/api/file/')) {
      const id = path.split('/').pop() || '';
      if (!/^[a-f0-9]+$/i.test(id)) return send(res, 404, { error: '文件不存在' });
      const f = db.prepare('SELECT * FROM files WHERE id=?').get(id);
      if (!f) return send(res, 404, { error: '文件不存在' });

      const mtUser = verifyMediaToken(url.searchParams.get('mt'));
      const isOwnerPortfolioFile = Boolean(owner && f.user === owner.id);
      const published = isOwnerPortfolioFile || db
        .prepare('SELECT json FROM publications WHERE user=?')
        .all(f.user)
        .some((p) => {
          const w = JSON.parse(p.json);
          return (
            w.media === path ||
            w.cover === path ||
            (Array.isArray(w.items) && w.items.some((it) => it.url === path || it.cover === path))
          );
        });
      if (user?.id !== f.user && mtUser !== f.user && !published) {
        return send(res, 403, { error: '无权访问该文件' });
      }

      const file = join(root, 'data/uploads', id);
      const st = statSync(file, { throwIfNoEntry: false });
      if (!st?.isFile()) return send(res, 404, { error: '文件不存在' });

      const size = st.size;
      res.setHeader('Content-Type', f.type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', published ? 'public, max-age=3600' : 'private, max-age=3600');

      const rangeMatch = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      if (rangeMatch && (rangeMatch[1] !== '' || rangeMatch[2] !== '')) {
        let start = 0;
        let end = size - 1;
        if (rangeMatch[1] === '') {
          const suffixLen = Number(rangeMatch[2]);
          start = Math.max(0, size - suffixLen);
        } else {
          start = Number(rangeMatch[1]);
          end = rangeMatch[2] ? Math.min(Number(rangeMatch[2]), size - 1) : size - 1;
        }
        if (start >= size || start > end || Number.isNaN(start) || Number.isNaN(end)) {
          res.writeHead(416, { 'Content-Range': `bytes */${size}` });
          return res.end();
        }
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Content-Length': end - start + 1,
        });
        if (req.method === 'HEAD') return res.end();
        return pipeStreamSafely(req, res, file, { start, end });
      }

      res.writeHead(200, { 'Content-Length': size });
      if (req.method === 'HEAD') return res.end();
      return pipeStreamSafely(req, res, file);
    }

    if (!isOwner || !user) return send(res, 401, { error: '仅限主理人登录后可执行管理操作' });

    if (path === '/api/profile' && req.method === 'PATCH') {
      const b = JSON.parse((await body(req)).toString() || '{}');
      const name = typeof b.name === 'string' ? b.name.trim() : user.name;
      const avatar = typeof b.avatar === 'string' ? b.avatar : user.avatar || '/media/avatar.jpg';
      const tagline =
        typeof b.tagline === 'string'
          ? b.tagline.trim().slice(0, 80)
          : typeof user.tagline === 'string'
            ? user.tagline
            : '独立影像创作者 · 导演 / 摄影 / 剪辑';
      const bio =
        typeof b.bio === 'string'
          ? b.bio.trim().slice(0, 300)
          : typeof user.bio === 'string'
            ? user.bio
            : '用影像记录现场，也记录正在发生的故事。';
      const contact =
        typeof b.contact === 'string'
          ? b.contact.trim().slice(0, 80)
          : typeof user.contact === 'string'
            ? user.contact
            : '';
      if (!name || [...name].length > 40) return send(res, 400, { error: '名称请输入1至40个字符' });
      if (!/^\/api\/file\//.test(avatar) && avatar !== '/media/avatar.png' && avatar !== '/media/avatar.jpg') {
        return send(res, 400, { error: '头像文件无效' });
      }
      db.prepare('UPDATE users SET name=?,avatar=?,tagline=?,bio=?,contact=? WHERE id=?').run(
        name,
        avatar,
        tagline,
        bio,
        contact,
        user.id,
      );
      return send(res, 200, {
        user: { id: user.id, email: user.email || '', name, avatar, tagline, bio, contact },
      });
    }

    if (path === '/api/state') {
      const readDocument = () => db.prepare('SELECT * FROM documents WHERE user=?').get(user.id);
      if (req.method === 'GET') {
        const row = readDocument();
        return send(res, 200, row ? { data: JSON.parse(row.json), version: row.version } : { data: null, version: 0 });
      }
      if (req.method !== 'PUT') return send(res, 405, { error: '请求方式不支持' });
      const b = JSON.parse((await body(req)).toString() || '{}');
      const row = readDocument();
      const currentVersion = row?.version ?? 0;
      if (b.version !== currentVersion) {
        return send(res, 409, {
          error: '其他设备已更新，已为你同步最新版本，请重试',
          data: row ? JSON.parse(row.json) : null,
          version: currentVersion,
        });
      }
      if (!b.data || !['works', 'projects', 'resources'].every((k) => Array.isArray(b.data[k]))) {
        return send(res, 400, { error: '内容格式不正确' });
      }
      const keepWorkIds = new Set(b.data.works.map((w) => `${user.id}-${w.id}`));
      for (const pub of db.prepare('SELECT id FROM publications WHERE user=?').all(user.id)) {
        if (!keepWorkIds.has(pub.id)) {
          db.prepare('DELETE FROM publications WHERE id=? AND user=?').run(pub.id, user.id);
        }
      }
      const ver = currentVersion + 1;
      db.prepare(
        'INSERT INTO documents VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET json=excluded.json,version=excluded.version',
      ).run(user.id, JSON.stringify(b.data), ver);
      return send(res, 200, { version: ver });
    }

    if (path === '/api/upload' && req.method === 'POST') {
      let decodedName = 'media';
      try {
        decodedName = decodeURIComponent(String(req.headers['x-file-name'] || 'media'));
      } catch {}
      const type = normalizeUploadMime(req.headers['content-type'], decodedName);
      if (!type) {
        return send(res, 400, {
          error: '支持 JPG、PNG、WebP、HEIC、MP4、MOV、WebM、MP3、M4A、WAV 等常用媒体格式',
        });
      }
      const limit = 1024 ** 3;
      if (Number(req.headers['content-length']) > limit) return send(res, 413, { error: '文件不能超过1GB' });

      const id = uid();
      const file = join('data/uploads', id);
      const handle = await open(file, 'wx');
      try {
        let size = 0;
        try {
          for await (const chunk of req) {
            size += chunk.length;
            if (size > limit) throw Error('文件过大');
            await handle.writeFile(chunk);
          }
        } finally {
          await handle.close();
        }
        if (size === 0) throw Error('文件内容为空');
        db.prepare('INSERT INTO files VALUES(?,?,?,?)').run(id, user.id, type, decodedName);
      } catch (e) {
        rmSync(file, { force: true });
        throw e;
      }
      return send(res, 200, { url: '/api/file/' + id, type });
    }

    if (path === '/api/publish' && req.method === 'POST') {
      const b = JSON.parse((await body(req)).toString() || '{}');
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db.prepare('SELECT * FROM documents WHERE user=?').get(user.id);
        const currentVersion = row?.version ?? 0;
        if (b.version !== currentVersion) {
          try { db.exec('ROLLBACK'); } catch {}
          return send(res, 409, {
            error: '内容已在其他窗口更新，已同步最新版本，请再次点击确认',
            data: row ? JSON.parse(row.json) : { works: [], projects: [], resources: [] },
            version: currentVersion,
          });
        }
        const data = row ? JSON.parse(row.json) : { works: [], projects: [], resources: [] };
        const work = data.works.find((item) => item.id === b.id);
        if (!work) {
          try { db.exec('ROLLBACK'); } catch {}
          return send(res, 404, { error: '未找到该作品，请先上传并保存作品后再发布' });
        }
        if (!work.title || !work.media) {
          try { db.exec('ROLLBACK'); } catch {}
          return send(res, 400, { error: '作品标题或媒体文件不完整，请先完善后再发布' });
        }
        const id = user.id + '-' + work.id;
        const pubUrl = '/desktop.html?public=' + encodeURIComponent(id);
        if (b.withdraw) {
          delete work.published;
          db.prepare('DELETE FROM publications WHERE id=? AND user=?').run(id, user.id);
        } else {
          work.published = pubUrl;
          db.prepare('INSERT OR REPLACE INTO publications VALUES(?,?,?)').run(
            id,
            user.id,
            JSON.stringify({
              ...work,
              author: user.name,
              publishedAt: new Date().toISOString(),
            }),
          );
        }
        const version = currentVersion + 1;
        db.prepare(
          'INSERT INTO documents VALUES(?,?,?) ON CONFLICT(user) DO UPDATE SET json=excluded.json,version=excluded.version',
        ).run(user.id, JSON.stringify(data), version);
        db.exec('COMMIT');
        return send(res, 200, { id, url: pubUrl, version, data, work });
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch {}
        throw e;
      }
    }

    return send(res, 404, { error: '接口不存在' });
  } catch (e) {
    console.error('[Bezalel API Error]', req.method, req.url, e?.message || e);
    const msg =
      e?.message === '文件过大'
        ? '文件不能超过1GB'
        : e?.message === '文件内容为空'
          ? '上传的文件为空，请重新选择'
          : '操作失败，请检查内容后重试';
    send(res, 400, { error: msg });
  }
}).listen(port, () => {
  console.log('映序 (Bezalel) 已启动（IPv4 + IPv6 双栈监听）：');
  console.log('  电脑工作台 (本机直连)：http://127.0.0.1:' + port + '/desktop.html');
  console.log('  手机模拟器预览：http://127.0.0.1:' + port + '/index.html');
  for (const origin of getLanOrigins()) {
    console.log('  同一 Wi-Fi 手机直连：' + origin);
  }
  const pub = getPublicOrigin();
  if (pub) console.log('  公网 HTTPS 手机/小程序直连：' + pub);

  // Auto-keep miniprogram/config.js synced with current Wi-Fi IP or public origin
  let lastWrittenBase = '';
  const syncMpConfig = () => {
    try {
      const lan = getLanOrigins()[0] || '';
      const target = getPublicOrigin() || lan || `http://127.0.0.1:${port}`;
      const combo = `${target}|${lan}`;
      if (combo === lastWrittenBase) return;
      lastWrittenBase = combo;
      const cfgPath = resolve(root, 'miniprogram/config.js');
      writeFileSync(
        cfgPath,
        `// 自动同步自 server.mjs（公网 HTTPS + Wi-Fi 自动回退）\nmodule.exports = {\n  apiBase: ${JSON.stringify(target)},\n  lanBase: ${JSON.stringify(lan)},\n  localBase: 'http://127.0.0.1:${port}'\n};\n`,
        'utf8',
      );
    } catch {}
  };
  syncMpConfig();
  setInterval(syncMpConfig, 30_000).unref();
});

process.on('uncaughtException', (err) => {
  console.error('[Bezalel uncaughtException]', err?.stack || err);
});
process.on('unhandledRejection', (err) => {
  console.error('[Bezalel unhandledRejection]', err);
});
