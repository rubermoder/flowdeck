import {validCycle} from './task-cycle.mjs';
import {taskFiles} from './task-files.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { appendFile, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { handleCalendar } from './calendar.mjs';
import { deviceSummary } from './device-health.mjs';
import { serviceSummary } from './service-health.mjs';
import { publishWorkbenchMessage, reminderMessage, streamPrivateMedia } from './messages.mjs';
import { hdIconsEnabled, pickHdIcon } from './hd-icons.mjs';

const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };
const iconTypes = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon', svg: 'image/svg+xml' };
const fileId = /^[a-f0-9]{32}\.(jpg|png|webp|mp4|webm)$/;
const bookmarkIconId = /^[a-f0-9]{32}\.(png|jpg|webp|ico|svg)$/;
const folderId = /^folder-[a-f0-9]{16}$/;
const id = x => typeof x === 'string' && /^[a-z0-9-]{1,80}$/.test(x);
const title = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 32;
const boolean = x => typeof x === 'boolean';
const hex = x => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
const range = (a, b) => x => Number.isInteger(x) && x >= a && x <= b;
const list = (fn, n = 2000) => a => Array.isArray(a) && a.length <= n && a.every(fn);
const object = o => !!o && typeof o === 'object' && !Array.isArray(o);
const shape = fields => o => object(o) && Object.entries(o).every(([k, v]) => Object.hasOwn(fields, k) && fields[k](v));
const map = fn => o => object(o) && Object.keys(o).length <= 2000 && Object.entries(o).every(([k, v]) => id(k) && fn(v));
const named = (fields, required) => obj => shape(fields)(obj) && required.every(key => Object.hasOwn(obj, key));

const engine = e => {
  if (!shape({ name: title, url: v => typeof v === 'string' && v.length <= 1000 })(e) || !e.name || !e.url) return false;
  try {
    const u = new URL(e.url);
    return u.protocol === 'https:' && e.url.startsWith(u.origin + '/') && !u.username && !u.password
      && e.url.split('%s').length === 2 && !/\s/.test(e.url);
  } catch { return false; }
};

export function validTree(folders) {
  if (!list(f => shape({ id: x => typeof x === 'string' && folderId.test(x), name: title, group: title, items: list(id) })(f)
    && f.id && f.name && f.group && f.items, 200)(folders)) return false;
  const nodes = new Map(folders.map(f => [f.id, f])), parent = new Map();
  if (nodes.size !== folders.length) return false;
  for (const f of folders) for (const key of f.items) {
    if (parent.has(key) || (nodes.has(key) && nodes.get(key).group !== f.group)) return false;
    parent.set(key, f.id);
  }
  for (const { id: fid } of folders) {
    let key = fid;
    for (let depth = 0; parent.has(key); depth++) {
      if (depth >= folders.length) return false;
      key = parent.get(key);
    }
  }
  return true;
}

const choice = { scene: id, macId: x => x === '' || id(x), macVideo: boolean, macPortrait: boolean, color: hex, endColor: hex, angle: range(0, 360) };
const style = { iconSize: range(32, 56), gap: range(6, 28), columns: range(0, 10), align: v => ['start', 'center'].includes(v), brightness: range(30, 120), blur: range(0, 24) };
const spaces = ['办公', '家庭', '创作', '娱乐'];
const slot = named({ column: range(1, 12), columns: range(1, 12), row: range(1, 2000) }, ['column', 'columns', 'row']);
const bookmark = named({
  id: v => typeof v === 'string' && /^bookmark-[a-f0-9]{24}$/.test(v),
  title: v => typeof v === 'string' && !!v.trim() && v.length <= 120,
  group: title,
  description: v => typeof v === 'string' && v.length <= 160,
  icon: v => typeof v === 'string' && bookmarkIconId.test(v),
  url: v => {
    if (typeof v !== 'string' || v.length > 4096) return false;
    try {
      const u = new URL(v);
      return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && u.href === v;
    } catch { return false; }
  },
}, ['id', 'title', 'group', 'url']);

const bookmarks = items => list(bookmark, 1000)(items) && new Set(items.map(t => t.id)).size === items.length
  && new Set(items.map(t => t.url)).size === items.length && Buffer.byteLength(JSON.stringify(items)) <= 256 * 1024;
const validDescription = v => typeof v === 'string' && v.length <= 20000;
const validTask = named({
  id,
  description: validDescription,
  text: v => typeof v === 'string' && !!v.trim() && v.length <= 4096,
  done: boolean,
  completedAt: range(1, 9999999999999),
  doing: boolean,
  paused: boolean,
  habit: boolean,
  memo: v => typeof v === 'boolean',
  priority: range(1, 4),
  recurrence: v => typeof v === 'string' && v.length <= 200,
  date: v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v),
  cycle: validCycle, duration: n=>Number.isInteger(n)&&n>0&&n<=525600, allDay: boolean, reminderOffsets: validOffsets, snoozedFrom: n => Number.isSafeInteger(n) && n>0, snoozeAt: n => Number.isSafeInteger(n) && n>0 && n%60000===0,
  remindAt: n => range(1000000000000, 9999999999999)(n) && n % 60000 === 0,
}, ['id', 'text', 'done']);
const validTasks = tasks => list(t => validTask(t) && !(t.paused && (t.done || t.doing)), 2000)(tasks) && new Set(tasks.map(t => t.id)).size === tasks.length;

const fields = {
  appearance: shape({
    ...choice, ...style,
    autoContrast: boolean,
    cycle: v => ['off', 'open', 'day', 'hour'].includes(v),
    cycleScope: v => typeof v === 'string' && v.length <= 64,
    favorites: list(named(choice, ['scene']), 80),
    recent: list(named(choice, ['scene']), 12),
    dislikedWallpapers: list(v => typeof v === 'string' && /^[a-z0-9:#._-]{1,120}$/.test(v), 1000),
    pages: list(named({ ...choice, ...style, name: title }, ['name', 'scene']), 200),
    transparency: range(35, 95),
    seconds: boolean,
    textColor: hex,
    clockColor: hex,
    radius: range(0, 50),
    showDescription: boolean,
    hideBookmarkUrl: boolean,
    immersiveHeader: boolean,
    hover: boolean,
  }),
  search: shape({ name: title, custom: list(engine, 32), suggest: boolean, history: boolean, directAppEnter: boolean }),
  layout: shape({
    positions: map(p => slot(p) && p.column <= p.columns),
    assignments: map(title),
    groups: list(title),
    removedGroups: list(title),
    tools: list(id),
    sizes: map(x => typeof x === 'string' && /^(?:[1-9]|1[0-2])x[1-9]\d{0,3}$/.test(x) && Number(x.split('x')[1]) <= 2000),
    bookmarks,
    folders: validTree,
    aliases: map(title),
    pins: list(id, 100),
    widgets: list(named({
      id: v => id(v) && v.startsWith('widget-'),
      group: title,
      position: p => slot(p) && p.column <= p.columns,
      kind: v => ['消息', '收藏', '待办', '日历', '服务', '设备状态', '天气', '便签'].includes(v),
    }, ['id', 'group', 'kind']), 100),
  }),
  desk: shape({
    used: map(range(0, Number.MAX_SAFE_INTEGER)),
    city: v => v === '' || title(v),
    note: v => typeof v === 'string' && v.length <= 4000,
    digest: boolean,
    alerts: boolean,
    tasks: validTasks,
  }),
};
fields.spaces = shape({
  active: v => spaces.includes(v),
  saved: o => object(o) && Object.entries(o).every(([name, s]) =>
    spaces.includes(name) && named({ appearance: fields.appearance, layout: fields.layout, group: title }, ['appearance', 'layout'])(s)),
});
const valid = shape(fields);

async function body(req, limit) {
  const chunks = []; let length = 0;
  for await (const part of req) {
    if ((length += part.length) > limit) return null;
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}

function checkType(buf, ext) {
  const sig = buf.toString('hex', 0, 8);
  return ext === 'jpg' ? sig.startsWith('ffd8ff')
    : ext === 'png' ? sig === '89504e470d0a1a0a'
    : ext === 'webm' ? sig.startsWith('1a45dfa3')
    : ext === 'mp4' ? buf.toString('ascii', 4, 8) === 'ftyp'
    : sig.startsWith('52494646') && buf.toString('ascii', 8, 12) === 'WEBP';
}

export function detectIconExt(buf, limit = 256 * 1024) {
  if (!buf || buf.length < 12 || buf.length > limit) return null;
  if (checkType(buf, 'png')) return 'png';
  if (checkType(buf, 'jpg')) return 'jpg';
  if (checkType(buf, 'webp')) return 'webp';
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0 && buf.length >= 22) return 'ico';
  const head = buf.subarray(0, Math.min(buf.length, 1024)).toString('utf8').trimStart()
    .replace(/^(?:<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*)+/, '');
  if (/^<svg[\s>]/i.test(head)) {
    const text = buf.toString('utf8');
    if (!/<script\b/i.test(text) && text.includes('</svg>')) return 'svg';
  }
  return null;
}

function isPublicIp(ip) {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return false;
    return true;
  }
  if (v === 6) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::' || low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('::ffff:')) return false;
    return true;
  }
  return false;
}

async function isPublicTarget(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.test')) return null;
  if (isIP(host)) return isPublicIp(host) ? u : null;
  try {
    const addrs = await lookup(host, { all: true });
    if (!addrs.length || !addrs.every(a => isPublicIp(a.address))) return null;
    return u;
  } catch { return null; }
}

async function safeFetchBytes(raw, maxBytes, timeoutMs = 3500) {
  let current = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await isPublicTarget(current);
    if (!u) return null;
    let res;
    try {
      res = await fetch(u.href, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; FlowDeck/1.0)', accept: 'image/*,*/*;q=0.8' },
      });
    } catch { return null; }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      try { current = new URL(loc, u).href; continue; } catch { return null; }
    }
    if (!res.ok) return null;
    const reader = res.body?.getReader();
    if (!reader) return null;
    const chunks = []; let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) { await reader.cancel().catch(() => {}); return null; }
        chunks.push(Buffer.from(value));
      }
    } catch { return null; }
    return { buf: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '', finalUrl: u.href };
  }
  return null;
}

export function extractHtmlIcons(html, baseUrl, inline = false) {
  const found = [];
  const links = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of links) {
    const rel = (/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag) || []).slice(1).find(Boolean) || '';
    if (!/\bicon\b|apple-touch-icon/i.test(rel)) continue;
    const href = (/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag) || []).slice(1).find(Boolean) || '';
    if (!href || (!inline && href.startsWith('data:'))) continue;
    try {
      const full = new URL(href, baseUrl).href;
      const sizes = (/\bsizes\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag) || []).slice(1).find(Boolean) || '';
      const maxDim = Math.max(0, ...(sizes.slice(0,256).match(/\d+/g) || []).map(Number));
      const score = (/apple-touch-icon/i.test(rel) ? 300 : /\.svg(\?|$)/i.test(full) ? 250 : /\.png(\?|$)/i.test(full) ? 200 : 100) + Math.min(256, maxDim);
      found.push({ url: full, score });
    } catch {}
  }
  return [...new Map(found.sort((a, b) => b.score - a.score).map(x => [x.url, x.url])).values()];
}

async function fetchSiteIcon(pageUrl) {
  const u = await isPublicTarget(pageUrl);
  if (!u) return null;
  const candidates = [];
  const page = await safeFetchBytes(u.href, 96 * 1024, 3000);
  if (page && /html/i.test(page.contentType)) {
    candidates.push(...extractHtmlIcons(page.buf.toString('utf8'), page.finalUrl).slice(0, 5));
  }
  for (const path of ['/apple-touch-icon.png', '/favicon.png', '/favicon.svg', '/favicon.ico']) {
    candidates.push(u.origin + path);
  }
  const tried = new Set();
  for (const target of candidates) {
    if (tried.has(target)) continue;
    tried.add(target);
    const res = await safeFetchBytes(target, 256 * 1024, 3000);
    if (!res) continue;
    const ext = detectIconExt(res.buf);
    if (ext) return { buf: res.buf, ext };
  }
  // 站点没有可用 favicon 时，联动 HD-Icons 图标库做精确/前缀匹配兜底。
  if (hdIconsEnabled) {
    try {
      const hint = page && /html/i.test(page.contentType)
        ? /<title[^>]*>([^<]{1,120})<\/title>/i.exec(page.buf.toString('utf8'))?.[1] : '';
      const picked = await pickHdIcon([hint, pageUrl], { detectExt: detectIconExt, minScore: 75 });
      if (picked) return { buf: picked.buf, ext: picked.ext };
    } catch {}
  }
  return null;
}

export async function storeBookmarkIcon(dir, buf, ext) {
  const iconsDir = join(dir, 'bookmark-icons');
  await mkdir(iconsDir, { recursive: true, mode: 0o700 });
  const name = createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + ext;
  const full = join(iconsDir, name);
  if (!existsSync(full)) {
    const tmp = full + '.' + randomBytes(4).toString('hex') + '.tmp';
    await writeFile(tmp, buf, { mode: 0o600 });
    await rename(tmp, full);
  }
  return name;
}

export function profileFor(directory, identity) {
  const dir = join(directory, 'preferences', createHash('sha256').update(identity.id).digest('hex'));
  const file = join(dir, 'settings.json');
  const read = async () => JSON.parse(await readFile(file, 'utf8').catch(e => { if (e.code === 'ENOENT') return '{}'; throw e; }));
  return { dir, file, read };
}

const queues = new Map();
function commit(key, fn) {
  const previous = queues.get(key) || Promise.resolve();
  const task = previous.catch(() => {}).then(fn);
  queues.set(key, task);
  return task.finally(() => { if (queues.get(key) === task) queues.delete(key); });
}

export function startTaskReminders(directory) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const { read } = profileFor(directory, { id: 'owner' });
      const data = await read();
      const tasks = data.desk?.tasks ?? [];
      const now = Date.now();
      for (const t of tasks) {
        const at=Math.max(...reminderTimes(t).filter(time=>time<=now));
        if (t.done || !Number.isFinite(at) || now-at>24*3600_000) continue;
        const deliveryId = at + '-' + createHash('sha256').update(t.id + ':' + at).digest('hex').slice(0, 24);
        await publishWorkbenchMessage(directory, {
          recipient: 'owner',
          source: '工作台待办',
          kind: 'notice',
          title: '待办提醒',
          text: t.text,
          group: { type: 'task', id: 'todo-' + t.id, title: '待办提醒' },
        }, deliveryId).catch(() => {});
      }
    } catch {}
    finally { running = false; }
  }, 30_000);
  timer.unref();
  return () => clearInterval(timer);
}

export async function handlePreferences(req, res, { directory, identity, path, url, reply, authorized }) {
  const { dir, file, read } = profileFor(directory, identity);
  const fail = (status = 400, message = '设置格式无效，请检查后再试。') => reply(res, status, { error: message });
 if(path.startsWith('/preferences/task-files/'))return taskFiles(req,res,{dir,read,path,url,authorized,body,commit,reply,streamPrivateMedia});

  if (path === '/preferences/calendar') {
    if (req.method !== 'GET' && !(authorized && req.method === 'PUT')) return fail(403, '请刷新后重试。');
    let input;
    if (req.method === 'PUT') {
      try { input = JSON.parse((await body(req, 8192)).toString()); } catch { return fail(); }
    }
    try { return reply(res, 200, await handleCalendar(directory, url.searchParams.get('month'), input)); }
    catch (error) { return error.expose ? fail(error.status, error.message) : fail(503, '日历暂不可用。'); }
  }

  if (path === '/preferences/task-history' && req.method === 'GET') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 160);
    const offset = Number(url.searchParams.get('offset') ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return fail();
    const data = await read();
    const rows = (data.desk?.tasks ?? [])
      .filter(t => t.done && t.text.toLowerCase().includes(q))
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    return reply(res, 200, { total: rows.length, items: rows.slice(offset, offset + 30) });
  }

  if (path === '/preferences/device-health' && req.method === 'GET') {
    return reply(res, 200, await deviceSummary(directory, url.search === '?fresh=1'));
  }

  if (path === '/preferences/status' && req.method === 'GET') {
    return reply(res, 200, await serviceSummary(directory, url.search === '?fresh=1'));
  }

  if (path.startsWith('/preferences/bookmark-icons/')) {
    const match = /^\/preferences\/bookmark-icons\/([a-f0-9]{32}\.(png|jpg|webp|ico|svg))$/.exec(path);
    if (!match || !['GET', 'HEAD'].includes(req.method)) return fail(404, '未找到书签图标。');
    const full = join(dir, 'bookmark-icons', match[1]);
    const info = await lstat(full).catch(() => null);
    if (!info?.isFile() || !info.size) return fail(404, '未找到书签图标。');
    return streamPrivateMedia(req, res, full, info, {
      'content-type': iconTypes[match[2]],
      'content-security-policy': "default-src 'none'; sandbox; frame-ancestors 'none'",
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    }, reply);
  }

  const name = path.slice('/preferences/'.length);
  if (fileId.test(name) && ['GET', 'HEAD'].includes(req.method)) {
    const data = await read();
    if (name !== data.wallpaper) return fail(404, '未找到壁纸。');
    const full = join(dir, name);
    const info = await lstat(full).catch(() => null);
    if (!info?.isFile()) return fail(404, '未找到壁纸。');
    return streamPrivateMedia(req, res, full, info, {
      'content-type': types[name.split('.')[1]],
      'cache-control': 'private, no-store',
      'accept-ranges': 'bytes',
      'x-content-type-options': 'nosniff',
    }, reply);
  }

  if (!authorized || req.method !== 'PUT') return fail(403, '请刷新工作台，重新保存。');
  await mkdir(dir, { recursive: true, mode: 0o700 });

  if (path === '/preferences/reminder') {
    let input;
    try { input = JSON.parse((await body(req, 1024)).toString()); } catch { return fail(); }
    if (!['complete', 'later', 'hour', 'tomorrow'].includes(input?.action)) return fail();
    const item = await reminderMessage(directory, identity.id, input.message);
    if (!item) return fail(404, '提醒已失效。');
    return commit(dir, async () => {
      const data = await read();
      const tasks = data.desk?.tasks ?? [];
      const task = tasks.find(t => t.id === item.key);
      if (!task || task.done || !reminderTimes(task).includes(item.at) || task.text !== item.text || item.at > Date.now()) return fail(409, '待办已更新。');
      const now = Date.now(), tomorrow = (Math.floor((now + 8 * 3600_000) / 86400_000) + 1) * 86400_000 + 3600_000;
      const change = input.action === 'complete'
        ? { done: true, completedAt: now, doing: undefined, paused: undefined }
        : { snoozedFrom: item.at, snoozeAt: input.action === 'tomorrow' ? tomorrow : (Math.floor(now / 60000) + (input.action === 'later' ? 10 : 60)) * 60000 };
      data.desk = { ...data.desk, tasks: tasks.map(t => t === task ? { ...t, ...change } : t) };
      await writeFile(file + '.tmp', JSON.stringify(data), { mode: 0o600 });
      await rename(file + '.tmp', file);
      return reply(res, 200, { ok: true });
    });
  }

  const part = join(dir, 'upload.part'), meta = join(dir, 'upload.json');
  if (path === '/preferences/upload') {
    const offset = Number(url.searchParams.get('offset')), ext = url.searchParams.get('ext'), key = url.searchParams.get('key');
    const bytes = await body(req, 768 * 1024);
    if (!bytes?.length || !Number.isInteger(offset) || offset < 0 || offset + bytes.length > 80 * 1024 * 1024
      || !Object.hasOwn(types, ext) || !/^[a-f0-9]{32}$/.test(key) || (offset === 0 && !checkType(bytes, ext))) return fail();
    return commit(dir, async () => {
      if (offset === 0) await writeFile(part, bytes, { mode: 0o600 });
      else {
        const info = JSON.parse(await readFile(meta, 'utf8').catch(() => '{}'));
        if (info.key !== key || ext !== info.ext || offset !== info.size || (await lstat(part)).size !== offset) {
          return fail(409, '上传已中断，请重新选择壁纸。');
        }
        await appendFile(part, bytes);
      }
      await writeFile(meta, JSON.stringify({ key, ext, size: offset + bytes.length }), { mode: 0o600 });
      return reply(res, 200, { ok: true });
    });
  }

  if (path === '/preferences/bookmark-icon') {
    const raw = await body(req, 384 * 1024);
    if (!raw) return fail(413, '图标文件过大。');
    let input;
    try { input = JSON.parse(raw.toString()); } catch { return fail(); }
    if (!object(input)) return fail();
    if (typeof input.iconPng === 'string') {
      const clean = input.iconPng.replace(/^data:image\/(?:png|jpeg|webp);base64,/, '');
      if (!clean || clean.length > 350000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return fail(400, '图标格式无效。');
      const buf = Buffer.from(clean, 'base64');
      const ext = detectIconExt(buf);
      if (!ext || !['png', 'jpg', 'webp'].includes(ext)) return fail(400, '请上传 PNG、JPEG 或 WebP 图标。');
      const icon = await storeBookmarkIcon(dir, buf, ext);
      return reply(res, 200, { icon });
    }
    if (typeof input.url === 'string' && input.url.length <= 4096) {
      const fetched = await fetchSiteIcon(input.url);
      if (!fetched) return reply(res, 200, { icon: null });
      const icon = await storeBookmarkIcon(dir, fetched.buf, fetched.ext);
      return reply(res, 200, { icon });
    }
    return fail();
  }

  if (path !== '/preferences') return fail(404);
  const bytes = await body(req, 2 * 1024 * 1024);
  let input;
  try { input = JSON.parse(bytes.toString()); } catch { return fail(); }
  if (!object(input)) return fail();
  const { upload, silent, ...patch } = input;
  if (!valid(patch) || !Object.keys(patch).length) return fail();
  return commit(dir, async () => {
    const data = await read(), old = data.wallpaper;
    if (silent !== true && patch.layout && data.layout && JSON.stringify(data.layout) !== JSON.stringify({ ...data.layout, ...patch.layout })) {
      const empty = { positions: {}, bookmarks: [], tools: [], groups: [], assignments: {}, folders: [], sizes: {}, widgets: [], aliases: {}, pins: [] };
      data.layoutHistory = [{ at: Date.now(), layout: { ...empty, ...data.layout } }, ...(data.layoutHistory ?? [])].slice(0, 8);
    }
    for (const [key, value] of Object.entries(patch)) data[key] = { ...data[key], ...value };
    if (upload !== undefined) {
      const info = JSON.parse(await readFile(meta, 'utf8').catch(() => '{}'));
      if ((data.appearance?.scene !== 'custom' && !data.appearance?.pages?.some(p => p.scene === 'custom'))
        || !upload || upload.key !== info.key || upload.size !== info.size || !(await lstat(part).catch(() => null))?.isFile()) {
        return fail(409, '壁纸尚未上传完成，请重试。');
      }
      data.wallpaper = randomBytes(16).toString('hex') + '.' + info.ext;
      await rename(part, join(dir, data.wallpaper));
    }
    await writeFile(file + '.tmp', JSON.stringify(data), { mode: 0o600 });
    await rename(file + '.tmp', file);
    if (upload && old && fileId.test(old)) await unlink(join(dir, old)).catch(() => {});
    return reply(res, 200, { preferences: data });
  });
}

export function validOffsets(values){
 return Array.isArray(values)&&values.length<=10&&new Set(values).size===values.length&&
  values.every(n=>Number.isInteger(n)&&n>=0&&n<=525600);
}
export function reminderTimes(t){
 if(!t.remindAt)return [];
 const times=(t.reminderOffsets??[0]).map(minutes=>t.remindAt-minutes*60000);
 if(!t.snoozeAt)return times;
 // A snoozed message is consumed. Later scheduled alerts stay actionable.
 return [...times.filter(at=>at>(t.snoozedFrom??0)),t.snoozeAt];
}
