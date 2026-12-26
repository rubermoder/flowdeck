import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { detectIconExt, storeBookmarkIcon, extractHtmlIcons } from './preferences.mjs';
import { hdIconsEnabled, pickHdIcon } from './hd-icons.mjs';
import { request } from 'node:http';
import { join } from 'node:path';

const SOCKET = process.env.DESKFLOW_DOCKER_SOCKET || '';
const HOST = (process.env.DESKFLOW_LAN_HOST || '').trim().toLowerCase();
const DATA_DIR = process.env.DESKFLOW_DATA || './data';
const OVERRIDES_FILE = join(DATA_DIR, 'docker-apps-overrides.json');
const EXCLUDE = new Set(['flowdeck', 'deskflow']);
const HD_ICONS_URL = (process.env.DESKFLOW_HD_ICONS_URL || '').trim().replace(/\/+$/, '');
// 多主机应用扫描：本机标签与远端 Dockter Agent 列表（JSON，仅存 600 权限的 env）。
// 每项 { name, url, token, host?, folder? }，通过 Agent 只读容器接口获取非本机应用。
const LOCAL_LABEL = (process.env.DESKFLOW_HOST_LABEL || 'NAS19').trim() || 'NAS19';
let REMOTE_AGENTS = [];
try {
  const raw = (process.env.DESKFLOW_REMOTE_AGENTS || '').trim();
  if (raw) {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) REMOTE_AGENTS = arr.filter(a => a && typeof a.url === 'string' && typeof a.token === 'string');
  }
} catch { REMOTE_AGENTS = []; }
export const integrations = {
  docker: Boolean((HOST && existsSync(SOCKET)) || REMOTE_AGENTS.length),
  lan: Boolean(HOST || REMOTE_AGENTS.length),
  hdIcons: Boolean(HD_ICONS_URL),
};

async function loadOverrides() {
  try {
    const custom = JSON.parse(await readFile(OVERRIDES_FILE, 'utf8'));
    if (custom && typeof custom === 'object' && !Array.isArray(custom)) {
      return custom;
    }
    throw Error('配置格式错误');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw Error('请检查 docker-apps-overrides.json');
  }
}

function dockerGet(path) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: SOCKET, path, method: 'GET', timeout: 6000 }, res => {
      const chunks = [];
      let size = 0;
      res.on('error', reject);
      res.on('data', c => {
        size += c.length;
        if (size > 8 * 1024 * 1024) res.destroy(Error('容器清单过大'));
        else chunks.push(c);
      });
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(Error('Docker API ' + res.statusCode));
        try { resolve(JSON.parse(body)); } catch { reject(Error('Docker API 返回非 JSON')); }
      });
    });
    req.on('timeout', () => req.destroy(Error('Docker API 超时')));
    req.on('error', reject);
    req.end();
  });
}

// 远端 Dockter Agent 只读接口：仅允许内网地址，避免被当作任意 URL 代理。
async function agentGet(path, remote) {
  const base = String(remote.url).trim().replace(/\/+$/, '');
  if (!isLanTarget(base + path)) throw Error('远端地址非内网：' + base);
  const res = await fetch(base + path, {
    headers: { Authorization: 'Bearer ' + remote.token, Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error('Agent API ' + res.status);
  const data = await res.json();
  if (data && data.success === false) throw Error(data.message || 'Agent 返回失败');
  return data;
}

// 把 Dockter Agent 的容器结构归一化为 Docker API 结构，复用同一套 URL 与图标逻辑。
function normalizeAgentContainer(c, remoteHost) {
  const ports = Object.entries(c.ports || {}).map(([k, v]) => {
    const [pub, proto] = String(v || '').split('/');
    const num = Number(pub);
    return num ? { PublicPort: num, PrivatePort: num, IP: remoteHost || '0.0.0.0', Type: proto || 'tcp' } : null;
  }).filter(Boolean);
  return { Id: c.id, Names: ['/' + (c.name || '')], Image: c.image || '', Labels: {}, Ports: ports };
}

const ICON_MAX_BYTES = 1024 * 1024;
const iconExt = buf => detectIconExt(buf, ICON_MAX_BYTES);

async function fetchBytes(url, maxBytes, timeoutMs = 2500) {
  // 内联 data: URL（不少应用把图标直接写在 <link rel="icon" href="data:image/svg+xml,...">）
  if (url.startsWith('data:')) {
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/i.exec(url);
    if (!m) return null;
    let buf;
    try {
      buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    } catch { return null; }
    if (!buf.length || buf.length > maxBytes) return null;
    return { buf, contentType: m[1] || '' };
  }
  let target = allowedTarget(url);
  if (!target) return null;
  try {
    // 跟随图标服务的内网重定向（最多 3 跳），但每一跳都校验目标仍在本机/Agent/图标库白名单内。
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(target, {
        redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; FlowDeck/1.0)', accept: 'image/*,*/*;q=0.8' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        target = allowedTarget(new URL(loc, target).href);
        if (!target) return null;
        continue;
      }
      if (!res.ok) return null;
      const reader = res.body?.getReader();
      if (!reader) return null;
      const chunks = []; let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) { await reader.cancel().catch(() => {}); return null; }
        chunks.push(Buffer.from(value));
      }
      return { buf: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '' };
    }
    return null;
  } catch { return null; }
}

async function collectIcons(targets, dir) {
  const results = [];
  for (let i = 0; i < targets.length; i += 4) {
    await Promise.all(targets.slice(i, i + 4).map(async t => {
      results.push({url:t.original, icon:await grabIcon(t.url, dir, t.hints || [])});
    }));
  }
  return results;
}

// 站点/容器图标抓取失败时，联动 HD-Icons 图标库按名称兜底并本地持久化。
async function hdIconFallback(hints, dir) {
  if (!hdIconsEnabled) return null;
  try {
    const picked = await pickHdIcon(hints, { detectExt: iconExt });
    if (!picked) return null;
    return await storeBookmarkIcon(dir, picked.buf, picked.ext);
  } catch { return null; }
}

async function grabIcon(url, dir, hints = []) {
  try {
    const deadline=Date.now()+4500;
    const candidates = [];
    const page = await fetchBytes(url, 96 * 1024);
    if (page && /html/i.test(page.contentType)) candidates.push(...extractHtmlIcons(page.buf.toString('utf8'), url, true).slice(0, 4));
    const origin = new URL(url).origin;
    for (const p of ['/apple-touch-icon.png', '/favicon.png', '/favicon.svg', '/favicon.ico']) candidates.push(origin + p);
    const tried = new Set();
    for (const target of candidates) {
      if (!target.startsWith('data:image/') && new URL(target).origin !== origin) continue;
      if (tried.has(target)) continue;
      tried.add(target);
      const left=deadline-Date.now();
      if(left<=0)break;
      const res = await fetchBytes(target, ICON_MAX_BYTES,Math.min(left,1500));
      if (!res) continue;
      const ext = iconExt(res.buf);
      if (ext) return await storeBookmarkIcon(dir, res.buf, ext);
    }
  } catch {}
  return await hdIconFallback(hints, dir);
}

function appFromContainer(c, host, ov = {}, opts = {}) {
  const labels = c.Labels || {};
  const name = (c.Names || []).map(n => n.replace(/^\//, '')).sort()[0] || c.Id?.slice(0, 12) || 'container';
  if (EXCLUDE.has(name) || ov.exclude) return null;
  const image = c.Image || '';
  let url = ov.url ? String(ov.url).replace(/\{host\}/g, host || HOST || '127.0.0.1') : '';
  if (!url) url = labels['homepage.href'] || labels['homarr.href'] || labels['deskflow.href'] || '';
  const ports = (c.Ports || []).filter(p => p.PublicPort && p.Type === 'tcp' && p.IP !== '::1' && p.IP !== '127.0.0.1')
    .sort((a, b) => a.PrivatePort - b.PrivatePort || a.PublicPort - b.PublicPort);
  if (!url && ports.length) {
    const prefer = [80, 443, 3000, 3800, 5000, 8000, 8080, 8096];
    const httpPort = ports.find(p => prefer.includes(p.PrivatePort)) || ports[0];
    const target = host;
    url = `${httpPort.PrivatePort === 443 ? 'https' : 'http'}://${target}:${httpPort.PublicPort}`;
  }
  if (!url) return null;
  try { const u=new URL(url); if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null; url=u.href; } catch { return null; }
  const title = ov.name || labels['homepage.name'] || labels['homarr.name'] || labels['deskflow.name'] || name;
  const group = ov.group || labels['homepage.group'] || labels['homarr.group'] || labels['deskflow.group'] || opts.folder || '';
  const label = opts.label || LOCAL_LABEL;
  return {
    id: 'nas-' + (opts.remote ? label + '-' : '') + c.Id.slice(0, 12),
    name: String(title).slice(0, 120),
    url,
    group: String(group).slice(0, 40),
    folder: opts.folder ? String(opts.folder).slice(0, 40) : undefined,
    host: label,
    container: name,
    image,
    ports: ports.map(p => p.PublicPort),
  };
}

// 仅允许抓取本机与已配置 Agent 节点地址，避免被当作任意 URL 的 SSRF 代理。
function allowedTarget(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol)) return null;
  if (u.username || u.password) return null;
  const allowed = [HOST, HD_ICONS_URL, ...REMOTE_AGENTS.map(a => String(a.host || '').trim().toLowerCase()).filter(Boolean)];
  const hosts = allowed.filter(Boolean).map(v => v.includes('://') ? new URL(v).hostname.toLowerCase() : v.toLowerCase());
  return hosts.includes(u.hostname.toLowerCase()) ? u.href : null;
}
function isLanTarget(raw) {
  const href = allowedTarget(raw);
  if (!href) return null;
  const u = new URL(href);
  return !u.search && !u.hash ? href : null;
}

export async function handleRefreshIcons(req, res, { reply, dir, readJson }) {
  try {
    const body = await readJson(req, 64 * 1024);
    const urls = Array.isArray(body?.urls) ? body.urls.filter(u => typeof u === 'string').slice(0, 60) : [];
    if (!urls.length) return reply(res, 400, { error: '没有需要刷新的图标。' });
    const extra = body?.hints && typeof body.hints === 'object' ? body.hints : {};
    const targets = urls.map(u => {
      const url = isLanTarget(u);
      if (!url) return null;
      const meta = extra[u] || {};
      const hints = [meta.name, meta.container, meta.image, u].filter(Boolean);
      return { original: u, url, hints };
    }).filter(Boolean);
    const results = await collectIcons(targets, dir);
    return reply(res, 200, { icons: results });
  } catch (e) {
    return reply(res, 502, { error: '刷新图标失败：' + (e.message || e) });
  }
}

// HD-Icons 图标库：把内网的 HD-Icons 服务代理给书签编辑器选用。
function hdIconUrl(type, name) {
  const folder = type === 'upload' ? 'upload' : 'HD-Icons/' + type;
  return `${HD_ICONS_URL}/icons/${folder}/${encodeURIComponent(name)}`;
}
function validItem(type,name) {
  return typeof type==='string' && /^[a-z0-9-]{1,64}$/i.test(type) &&
    typeof name==='string' && /^[^/\\%?#\x00-\x1f]{1,180}\.(png|webp|jpe?g|svg|ico)$/i.test(name);
}

export async function handleHdIconSearch(req, res, { reply, url }) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
  if (!q) return reply(res, 200, { items: [] });
  try {
    const target = `${HD_ICONS_URL}/images?type=all&search=${encodeURIComponent(q)}`;
    const data = await fetchBytes(target, 2 * 1024 * 1024, 6000);
    if (!data) throw Error('图标库不可用');
    const rows = JSON.parse(data.buf.toString());
    const items = (Array.isArray(rows) ? rows : []).filter(r=>r && validItem(r.type,r.name)).slice(0,120)
      .map(({name,type})=>({name,type,thumb:'/api/workbench/hd-icons/preview?'+new URLSearchParams({type,name})}));
    return reply(res, 200, { items });
  } catch (e) {
    return reply(res, 502, { error: '搜索图标库失败，请检查服务配置。' });
  }
}

export async function handleHdIconPick(req, res, { reply, dir, readJson }) {
  try {
    const preview = req.method === 'GET';
    const {type,name} = preview ? Object.fromEntries(new URL(req.url,'http://localhost').searchParams) : await readJson(req, 16384);
    if (!validItem(type,name)) return reply(res,400,{error:'图标地址无效。'});
    const file = await fetchBytes(hdIconUrl(type,name),ICON_MAX_BYTES,8000);
    if (!file) return reply(res,502,{error:'图标不可用或过大。'});
    const {buf}=file;
    const ext = iconExt(buf);
    if (!ext) return reply(res, 400, { error: '不支持的图标格式。' });
    if (preview) {
      res.writeHead(200,{'content-type':ext==='svg'?'image/svg+xml':ext==='jpg'?'image/jpeg':ext==='ico'?'image/x-icon':'image/'+ext,
        'content-security-policy':"default-src 'none'; sandbox",'x-content-type-options':'nosniff','cache-control':'private, max-age=300'});
      return res.end(buf);
    }
    const icon = await storeBookmarkIcon(dir, buf, ext);
    return reply(res, 200, { icon });
  } catch (e) {
    return reply(res, 502, { error: '获取图标失败：' + (e.message || e) });
  }
}

// 跨主机同名应用自动消歧：同一名称出现在多个主机时统一追加「 · <主机标签>」；
// 仍重名（同主机多容器）时再追加容器名/端口，确保导入书签后不会撞名。
function disambiguateApps(apps) {
  const byName = new Map();
  for (const app of apps) {
    const key = app.name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(app);
  }
  for (const group of byName.values()) {
    if (new Set(group.map(a => a.host)).size < 2) continue;
    for (const app of group) {
      const suffix = ' · ' + app.host;
      app.name = (app.name.slice(0, 120 - suffix.length) + suffix).slice(0, 120);
    }
  }
  const seen = new Set();
  for (const app of apps) {
    const key = app.name.trim().toLowerCase();
    if (seen.has(key)) {
      const extra = [app.container, ...(app.ports || [])].filter(Boolean).join(':');
      if (extra) {
        const suffix = ' · ' + extra;
        app.name = (app.name.slice(0, 120 - suffix.length) + suffix).slice(0, 120);
      }
    }
    seen.add(app.name.trim().toLowerCase());
  }
  return apps;
}

export async function handleDockerApps(req, res, { reply, dir }) {
  const apps = [];
  const warnings = [];
  let overrides = {};
  try { overrides = await loadOverrides(); } catch (e) { warnings.push('覆盖配置读取失败：' + (e.message || e)); }
  // 1) 本机 Docker socket（保持原有行为，增加按主机分组的 folder）。
  if (existsSync(SOCKET)) {
    try {
      const containers = await dockerGet('/containers/json?all=0');
      const folder = LOCAL_LABEL + ' 应用';
      for (const c of containers) {
        const name = (c.Names || []).map(n => n.replace(/^\//, '')).sort()[0] || '';
        const app = appFromContainer(c, HOST, overrides[name] || {}, { label: LOCAL_LABEL, folder });
        if (app) apps.push(app);
      }
    } catch (e) {
      warnings.push('本机 Docker 扫描失败：' + (e.message || e));
    }
  } else if (!REMOTE_AGENTS.length) {
    return reply(res, 503, { error: '未检测到 Docker socket。请检查受限代理配置。' });
  }
  // 2) 远端 Dockter Agent：只读容器接口，失败不影响本机结果。
  for (const remote of REMOTE_AGENTS) {
    const label = String(remote.name || remote.label || new URL(remote.url).hostname).trim();
    const remoteHost = String(remote.host || new URL(remote.url).hostname).trim().toLowerCase();
    const folder = remote.folder || label + ' 应用';
    try {
      const data = await agentGet('/api/v1/containers/list', remote);
      const rows = Array.isArray(data?.data) ? data.data : [];
      for (const c of rows) {
        if (c.status && c.status !== 'running') continue;
        const name = c.name || '';
        const ov = overrides[label + '/' + name] || overrides[name] || {};
        const app = appFromContainer(normalizeAgentContainer(c, remoteHost), remoteHost, ov,
          { label, folder, remote: true });
        if (app) apps.push(app);
      }
    } catch (e) {
      warnings.push(label + ' 扫描失败：' + (e.message || e));
    }
  }
  disambiguateApps(apps);
  apps.sort((a, b) => (a.host + a.name).localeCompare(b.host + b.name));
  const results = await collectIcons(apps.map(a => ({
    original: a.url, url: a.url,
    hints: [a.container, a.image, a.name, a.url],
  })), dir);
  const icons = new Map(results.map(r => [r.url, r.icon]));
  return reply(res, 200, { apps: apps.map(a => ({ ...a, icon: icons.get(a.url) || null })),
    count: apps.length, ...(warnings.length ? { warnings } : {}) });
}
