import { createHash, randomBytes } from 'node:crypto';
import { link, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

let webPushModule = null;
async function loadWebPush() {
  if (webPushModule !== null) return webPushModule;
  try {
    webPushModule = await import('web-push');
  } catch {
    webPushModule = false;
  }
  return webPushModule;
}

const hash = value => createHash('sha256').update(value).digest('hex');
const root = directory => join(directory, 'push');
const readJson = async file => {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};
const remove = path => unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
const subscriptionPath = (folder, endpoint) => join(folder, hash(endpoint) + '.json');

function pushEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const endpoint = new URL(value);
    const host = endpoint.hostname;
    const provider = host.endsWith('.push.apple.com') || host === 'web.push.apple.com'
      || host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com';
    if (endpoint.protocol === 'https:' && provider && !endpoint.username && !endpoint.password && !endpoint.port && !endpoint.hash && endpoint.pathname !== '/') {
      return endpoint.href;
    }
  } catch {}
  return null;
}

function pushKeys(keys) {
  const encoded = (value, size) => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value)
    && Buffer.from(value, 'base64url').length === size
    && Buffer.from(value, 'base64url').toString('base64url') === value;
  return encoded(keys?.auth, 16) && encoded(keys?.p256dh, 65) && Buffer.from(keys.p256dh, 'base64url')[0] === 4
    ? { auth: keys.auth, p256dh: keys.p256dh } : null;
}

async function atomicJson(file, value, exclusive = false) {
  const temporary = file + '.' + randomBytes(10).toString('hex');
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    if (exclusive) await link(temporary, file);
    else await rename(temporary, file);
  } finally {
    await remove(temporary);
  }
}

async function vapid(directory, webPush) {
  const folder = root(directory);
  const file = join(folder, 'vapid.json');
  const prior = await readJson(file);
  if (prior) return prior;
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const keys = webPush.generateVAPIDKeys();
  try { await atomicJson(file, keys, true); return keys; }
  catch (error) { if (error.code !== 'EEXIST') throw error; return readJson(file); }
}

async function readBody(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) return null;
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

export async function handlePush(req, res, { directory, account, origin, secure, path, reply }) {
  const webPush = await loadWebPush();
  if (!webPush) return reply(res, 501, { error: '当前部署未启用 Web Push（可选安装 web-push 依赖后开启）。' });
  if (!secure) return reply(res, 403, { error: '系统通知需要 HTTPS。' });
  if (path === '/push' && req.method === 'GET') {
    return reply(res, 200, { publicKey: (await vapid(directory, webPush)).publicKey });
  }
  if (!((path === '/push' && ['POST', 'DELETE'].includes(req.method)) || (path === '/push/status' && req.method === 'POST'))) {
    return reply(res, 404, { error: '未找到此操作。' });
  }
  if (req.headers.origin && req.headers.origin !== origin) return reply(res, 403, { error: '请求来源无效。' });
  const input = await readBody(req);
  const endpoint = pushEndpoint(input?.endpoint);
  if (!endpoint) return reply(res, 400, { error: '无效的通知订阅。' });
  const folder = join(root(directory), 'subscriptions');
  const file = subscriptionPath(folder, endpoint);
  const existing = await readJson(file);
  if (path === '/push/status') return reply(res, 200, { enabled: existing?.account === account });
  if (req.method === 'DELETE') {
    if (existing?.account === account) await remove(file);
    return reply(res, 200, { enabled: false });
  }
  const keys = pushKeys(input.keys);
  if (!keys) return reply(res, 400, { error: '无效的通知密钥。' });
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await atomicJson(file, { account, subscription: { endpoint, keys }, revision: randomBytes(12).toString('hex') });
  return reply(res, 200, { enabled: true });
}

function preview(record) {
  const text = record.text?.trim() || record.attachments.map(file => file.name).join('、');
  return Array.from(text.replace(/\s+/g, ' ')).slice(0, 140).join('') || '打开工作台查看消息。';
}

export async function sendWorkbenchPush(directory, account, record, readUnreadCount) {
  const webPush = await loadWebPush();
  if (!webPush) return [];
  const siteOrigin = (process.env.PUBLIC_ORIGIN || '').trim();
  if (!siteOrigin.startsWith('https://')) return [];
  const folder = join(root(directory), 'subscriptions');
  const files = await readdir(folder).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  const subscriptions = (await Promise.all(files.filter(f => /^[a-f0-9]{64}\.json$/.test(f)).map(async name => {
    const file = join(folder, name);
    return { file, value: await readJson(file) };
  }))).filter(({ value }) => value?.account === account && pushEndpoint(value.subscription?.endpoint) && pushKeys(value.subscription?.keys));
  const results = [];
  if (!subscriptions.length) return results;
  const keys = await vapid(directory, webPush);
  const count = await readUnreadCount();
  const title = record.title, body = preview(record), tag = record.id;
  const destination = new URL('/', siteOrigin);
  destination.search = new URLSearchParams({ messages: '1', message: tag }).toString();
  const payload = JSON.stringify({
    web_push: 8030, mutable: false, app_badge: count,
    notification: { title, body, tag, navigate: destination.href },
    title, body, tag, count,
    ...(record.source === '工作台待办' && record.group?.id?.startsWith('todo-') ? { taskReminder: true } : {}),
  });
  for (let i = 0; i < subscriptions.length; i += 8) {
    await Promise.all(subscriptions.slice(i, i + 8).map(async ({ file, value }) => {
      try {
        const response = await webPush.sendNotification(value.subscription, payload, {
          vapidDetails: { subject: siteOrigin + '/', ...keys },
          TTL: 3600, timeout: 4500, topic: hash(record.id).slice(0, 28),
        });
        results.push({ status: response?.statusCode ?? null });
      } catch (error) {
        results.push({ status: error.statusCode ?? null });
        if ([404, 410].includes(error.statusCode)) await remove(file);
      }
    }));
  }
  return results;
}
