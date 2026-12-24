import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { createAuth } from './auth.mjs';
import { integrations, handleDockerApps, handleRefreshIcons, handleHdIconSearch, handleHdIconPick } from './docker-apps.mjs';
import { loadDeviceRegistry, startDeviceMonitor } from './device-health.mjs';
import { handleMessages, publishWorkbenchMessage } from './messages.mjs';
import { handlePreferences, profileFor, startTaskReminders } from './preferences.mjs';
import { handlePush } from './push.mjs';
import { ensureSeedData } from './seed.mjs';

const PORT = Number(process.env.PORT || 3800);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = resolve(process.env.DESKFLOW_DATA || './data');
const DIST_DIR = resolve('./dist');
const API_PREFIX = '/api/workbench';
const ICON_LIMIT = 96 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function reply(res, status, data, headers = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

async function readJsonBody(req, limit = 128 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const toolRevision = tool => createHash('sha256').update(JSON.stringify(tool)).digest('hex');
const validUrl = raw => {
  const target = new URL(raw);
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
    throw Error('Invalid URL');
  }
  return target.href;
};
const validIcon = icon => typeof icon === 'string' && icon.length <= ICON_LIMIT && /^[A-Za-z0-9+/]+={0,2}$/.test(icon);

async function readWorkbench(directory) {
  return JSON.parse(await readFile(join(directory, 'workbench.json'), 'utf8'));
}

async function writeWorkbench(directory, value) {
  const tmp = join(directory, `workbench-${randomBytes(6).toString('hex')}.tmp`);
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  await rename(tmp, join(directory, 'workbench.json'));
}

function presentTool(tool, validDevices) {
  const { id, title, description, group, url, lanUrl, device } = tool;
  const revision = toolRevision(tool);
  const icon = tool.icon !== false ? `${API_PREFIX}/icons/${id}.png${tool.iconPng ? '?v=' + revision : ''}` : undefined;
  return {
    id, title, description, group,
    url: validUrl(url),
    ...(lanUrl && { lanUrl: validUrl(lanUrl) }),
    ...(device && validDevices.has(device) ? { device } : {}),
    icon,
    revision,
  };
}

async function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  let full = resolve(DIST_DIR, '.' + safePath);
  if (!full.startsWith(DIST_DIR)) return false;
  let info = await lstat(full).catch(() => null);
  if (!info?.isFile()) {
    full = join(DIST_DIR, 'index.html');
    info = await lstat(full).catch(() => null);
    if (!info?.isFile()) return false;
  }
  const ext = extname(full).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    'content-length': info.size,
  });
  if (req.method === 'HEAD') return res.end(), true;
  createReadStream(full).pipe(res);
  return true;
}

await ensureSeedData(DATA_DIR);
const auth = await createAuth(DATA_DIR);
startDeviceMonitor(DATA_DIR);
startTaskReminders(DATA_DIR);

const server = createServer(async (req, res) => {
  try {
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers.host || `127.0.0.1:${PORT}`;
    const origin = `${proto}://${host}`;
    const url = new URL(req.url || '/', origin);
    const pathname = url.pathname;

    // Health check endpoint
    if (pathname === '/api/health') {
      return reply(res, 200, { ok: true, app: 'flowdeck' });
    }

    // Auth endpoints
    if (pathname === '/api/auth/session' && req.method === 'GET') {
      const identity = auth.verifyCookie(req.headers.cookie);
      return reply(res, 200, {
        authenticated: Boolean(identity),
        passwordEnabled: auth.passwordEnabled,
        account: identity ? { id: identity.id, name: identity.name } : null,
      });
    }
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req, 4096);
      if (!auth.verifyPassword(body.password)) {
        return reply(res, 401, { error: '密码不正确。' });
      }
      return reply(res, 200, { ok: true }, { 'set-cookie': auth.issueSessionCookie(proto === 'https') });
    }
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      return reply(res, 200, { ok: true }, { 'set-cookie': auth.clearSessionCookie() });
    }

    // Webhook message publishing (supports Bearer token auth without browser cookie)
    if (pathname === `${API_PREFIX}/messages/publish` && req.method === 'POST') {
      const expectedToken = (process.env.DESKFLOW_WEBHOOK_TOKEN || '').trim();
      const header = req.headers.authorization || '';
      const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      const cookieUser = auth.verifyCookie(req.headers.cookie);
      const tokenOk = expectedToken && bearer && bearer.length === expectedToken.length
        && timingSafeEqual(Buffer.from(bearer), Buffer.from(expectedToken));
      if (!tokenOk && !cookieUser) {
        return reply(res, 401, { error: '未授权的 Webhook 请求。' });
      }
      const input = await readJsonBody(req, 128 * 1024);
      const id = await publishWorkbenchMessage(DATA_DIR, {
        recipient: 'owner',
        source: input.source || 'Webhook',
        title: input.title,
        text: input.text || '',
        kind: input.kind,
        group: input.group,
      });
      return reply(res, 200, { ok: true, id });
    }

    // Workbench API routes
    if (pathname === API_PREFIX || pathname.startsWith(API_PREFIX + '/')) {
      const identity = auth.verifyCookie(req.headers.cookie);
      if (!identity) return reply(res, 401, { error: '请先登录工作台。' });
      const path = pathname.slice(API_PREFIX.length);
      const authorized = auth.verifyWriteToken(identity.id, req.headers['x-resource-token']);

      // Optional user-supplied aerial wallpaper directory (data/wallpapers/)
      if (path.startsWith('/wallpapers/')) {
        const name = path.slice('/wallpapers/'.length);
        if (!/^[a-z0-9._-]+$/i.test(name)) return reply(res, 404, { error: 'Not found' });
        const full = join(DATA_DIR, 'wallpapers', name);
        const info = await lstat(full).catch(() => null);
        if (!info?.isFile()) {
          if (name === 'index.json') return reply(res, 200, []);
          return reply(res, 404, { error: 'Not found' });
        }
        const ext = extname(name).toLowerCase();
        res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'private, max-age=3600', 'content-length': info.size });
        createReadStream(full).pipe(res);
        return;
      }

      if (path === '/push' || path.startsWith('/push/')) {
        return await handlePush(req, res, { directory: DATA_DIR, account: identity.id, origin, secure: proto === 'https', path, reply });
      }

      if (path === '/messages' || path.startsWith('/messages/')) {
        return await handleMessages(req, res, { directory: DATA_DIR, account: identity.id, url, reply });
      }

      if (path === '/preferences' || path.startsWith('/preferences/')) {
        return await handlePreferences(req, res, { directory: DATA_DIR, identity, path, url, reply, authorized });
      }

      if (path === '/devices' && req.method === 'GET') {
        const list = await loadDeviceRegistry(DATA_DIR);
        return reply(res, 200, Object.fromEntries(list.map(d => [d.id, d.name])));
      }

      if (path.startsWith('/docker/') || path.startsWith('/hd-icons/')) {
        const enabled = path.startsWith('/hd-icons/') ? integrations.hdIcons : path === '/docker/apps' ? integrations.docker : integrations.lan;
        if (!enabled) return reply(res,403,{error:'请先配置对应服务。'});
        if (auth.passwordEnabled && req.method === 'POST' && !authorized) return reply(res,403,{error:'请刷新后重试。'});
      }
      if (path === '/docker/apps' && req.method === 'GET') {
        return await handleDockerApps(req, res, { reply, dir: profileFor(DATA_DIR, identity).dir });
      }

      if (path === '/docker/icons' && req.method === 'POST') {
        return await handleRefreshIcons(req, res, { reply, dir: profileFor(DATA_DIR, identity).dir, readJson: readJsonBody });
      }

      if (path === '/hd-icons/search' && req.method === 'GET') {
        return await handleHdIconSearch(req, res, { reply, url });
      }

      if ((path === '/hd-icons/pick' && req.method === 'POST') || (path === '/hd-icons/preview' && req.method === 'GET')) {
        return await handleHdIconPick(req, res, { reply, dir: profileFor(DATA_DIR, identity).dir, readJson: readJsonBody });
      }

      const iconMatch = /^\/icons\/([a-z0-9-]{1,80})\.png$/.exec(path);
      if (iconMatch && ['GET', 'HEAD'].includes(req.method)) {
        const { tools } = await readWorkbench(DATA_DIR);
        const found = tools.find(t => t.id === iconMatch[1]);
        if (!found?.iconPng) return reply(res, 404, { error: 'Icon not found' });
        const buf = Buffer.from(found.iconPng, 'base64');
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'private, max-age=31536000', 'content-length': buf.length });
        return res.end(req.method === 'HEAD' ? undefined : buf);
      }

      // Main catalog read
      if ((path === '' || path === '/') && req.method === 'GET') {
        const [value, prefs, devList] = await Promise.all([
          readWorkbench(DATA_DIR),
          profileFor(DATA_DIR, identity).read(),
          loadDeviceRegistry(DATA_DIR),
        ]);
        const validDevices = new Set(devList.map(d => d.id));
        const groups = [...new Set([...(value.groups || []), ...value.tools.map(t => t.group)])];
        const token = auth.issueWriteToken(identity.id);
        return reply(res, 200, {
          tools: value.tools.map(t => presentTool(t, validDevices)),
          groups,
          integrations,
          canManage: true,
          token,
          preferencesToken: token,
          preferencesOwner: identity.id,
          preferences: prefs,
          devices: Object.fromEntries(devList.map(d => [d.id, d.name])),
          openTodoApp: false,
          taskService: false,
        });
      }

      // Tool & group writes
      if (!authorized) return reply(res, 403, { error: '写操作令牌已过期，请重试。' });
      const value = await readWorkbench(DATA_DIR);
      const devList = await loadDeviceRegistry(DATA_DIR);
      const validDevices = new Set(devList.map(d => d.id));

      if (path === '/groups' && ['POST', 'PUT'].includes(req.method)) {
        const body = await readJsonBody(req, 4096);
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 32) return reply(res, 400, { error: '页面名称无效。' });
        const groups = [...new Set([...(value.groups || []), ...value.tools.map(t => t.group)])];
        if (req.method === 'POST') {
          if (!groups.includes(name)) groups.push(name);
        } else {
          const prev = typeof body.previous === 'string' ? body.previous.trim() : '';
          const idx = groups.indexOf(prev);
          if (idx >= 0) groups[idx] = name;
          for (const t of value.tools) if (t.group === prev) t.group = name;
        }
        value.groups = [...new Set(groups)];
        await writeWorkbench(DATA_DIR, value);
        return reply(res, 200, { groups: value.groups, tools: value.tools.map(t => presentTool(t, validDevices)) });
      }

      if ((path === '' || path === '/') && req.method === 'POST') {
        const body = await readJsonBody(req, 4096 + ICON_LIMIT);
        const id = typeof body.id === 'string' && /^[a-z0-9-]{1,80}$/.test(body.id) ? body.id : 'tool-' + randomBytes(6).toString('hex');
        const tool = {
          id,
          title: String(body.title || '').trim().slice(0, 80),
          description: String(body.description || '').trim().slice(0, 160),
          group: String(body.group || '').trim().slice(0, 32),
          url: validUrl(String(body.url || '').trim()),
          ...(body.lanUrl ? { lanUrl: validUrl(String(body.lanUrl).trim()) } : {}),
          ...(body.device && validDevices.has(body.device) ? { device: body.device } : {}),
          icon: Boolean(body.iconPng),
          ...(body.iconPng && validIcon(body.iconPng) ? { iconPng: body.iconPng } : {}),
        };
        if (!tool.title || !tool.group) return reply(res, 400, { error: '请填写完整的卡片信息。' });
        value.tools.push(tool);
        if (!value.groups.includes(tool.group)) value.groups.push(tool.group);
        await writeWorkbench(DATA_DIR, value);
        return reply(res, 200, { tool: presentTool(tool, validDevices) });
      }

      const itemMatch = /^\/([a-z0-9-]{1,80})$/.exec(path);
      if (itemMatch && ['PUT', 'DELETE'].includes(req.method)) {
        const idx = value.tools.findIndex(t => t.id === itemMatch[1]);
        if (idx < 0) return reply(res, 404, { error: '找不到该卡片。' });
        if (req.method === 'DELETE') {
          value.tools.splice(idx, 1);
          await writeWorkbench(DATA_DIR, value);
          return reply(res, 200, { tool: null });
        }
        const body = await readJsonBody(req, 4096 + ICON_LIMIT);
        const current = value.tools[idx];
        const updated = {
          ...current,
          title: String(body.title ?? current.title).trim().slice(0, 80),
          description: String(body.description ?? current.description).trim().slice(0, 160),
          group: String(body.group ?? current.group).trim().slice(0, 32),
          url: validUrl(String(body.url ?? current.url).trim()),
        };
        if (body.lanUrl === null || body.lanUrl === '') delete updated.lanUrl;
        else if (body.lanUrl) updated.lanUrl = validUrl(String(body.lanUrl).trim());
        if (body.device === null || body.device === '') delete updated.device;
        else if (body.device && validDevices.has(body.device)) updated.device = body.device;
        if (body.iconPng === null) { delete updated.iconPng; updated.icon = false; }
        else if (body.iconPng && validIcon(body.iconPng)) { updated.iconPng = body.iconPng; updated.icon = true; }
        value.tools[idx] = updated;
        await writeWorkbench(DATA_DIR, value);
        return reply(res, 200, { tool: presentTool(updated, validDevices) });
      }

      return reply(res, 404, { error: '未找到工作台接口。' });
    }

    // Serve built SPA in production
    if (['GET', 'HEAD'].includes(req.method) && existsSync(DIST_DIR)) {
      if (await serveStatic(req, res, pathname)) return;
    }

    reply(res, 404, { error: 'Not found' });
  } catch (error) {
    const status = Number.isInteger(error?.status) ? error.status : 500;
    reply(res, status, { error: error?.message || '服务内部错误。' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`FlowDeck listening on http://${HOST}:${PORT} (data: ${DATA_DIR})`);
});
