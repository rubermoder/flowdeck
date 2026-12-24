// 内网图标库兜底：站点/容器抓不到图标时，依次匹配 HD-Icons 与 Dockter 本地图标库并持久化。
// 所有请求严格限制在已配置的两个内网图标服务 origin 内，避免被当作任意 URL 代理。
const HD_ICONS_URL = (process.env.DESKFLOW_HD_ICONS_URL || '').trim().replace(/\/+$/, '');
const DOCKTER_ICONS_URL = (process.env.DESKFLOW_DOCKTER_ICONS_URL || '').trim().replace(/\/+$/, '');
export const hdIconsEnabled = Boolean(HD_ICONS_URL || DOCKTER_ICONS_URL);
const ALLOWED_ORIGINS = new Set([HD_ICONS_URL, DOCKTER_ICONS_URL].filter(Boolean).map(v => {
  try { return new URL(v).origin; } catch { return null; }
}).filter(Boolean));

const MAX_BYTES = 1024 * 1024;
const CACHE_TTL = 10 * 60 * 1000;
const searchCache = new Map();
const STOP_WORDS = new Set([
  'nas', 'nas19', 'nas22', 'server', 'service', 'services', 'app', 'apps', 'agent',
  'docker', 'compose', 'container', 'containers', 'host', 'local', 'lan', 'home',
  'latest', 'image', 'tool', 'tools', 'www', 'com', 'cn', 'net', 'org',
  '影音', '服务器', '下载', '云盘', '网络', '代理', '工作台', '工具', '后台', '服务',
]);

export function validHdIconItem(type, name) {
  return typeof type === 'string' && /^[a-z0-9-]{1,64}$/i.test(type) &&
    typeof name === 'string' && /^[^/\\%?#\x00-\x1f]{1,180}\.(png|webp|jpe?g|svg|ico)$/i.test(name);
}

export function hdIconUrl(type, name) {
  const folder = type === 'upload' ? 'upload' : 'HD-Icons/' + type;
  return `${HD_ICONS_URL}/icons/${folder}/${encodeURIComponent(name)}`;
}
function dockterIconUrl(name) {
  return `${DOCKTER_ICONS_URL}/api/v1/icons/local/${encodeURIComponent(name)}`;
}

async function fetchBytes(url, maxBytes = MAX_BYTES, timeoutMs = 3000) {
  if (!hdIconsEnabled) return null;
  let target = allowedIconUrl(url);
  if (!target) return null;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const res = await fetch(target, {
        redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; FlowDeck/1.0)', accept: 'image/*,*/*;q=0.8' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        target = allowedIconUrl(new URL(loc, target).href);
        if (!target) return null;
        continue;
      }
      if (!res.ok) return null;
      const reader = res.body?.getReader();
      if (!reader) return null;
      const chunks = [];
      let total = 0;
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

function allowedIconUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  return ALLOWED_ORIGINS.has(u.origin) ? u.href : null;
}

async function searchHdIcons(keyword) {
  if (!HD_ICONS_URL) return [];
  const key = 'hd:' + keyword.toLowerCase();
  const cached = searchCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL) return cached.items;
  let items = [];
  try {
    const url = `${HD_ICONS_URL}/images?type=all&search=${encodeURIComponent(keyword)}`;
    const data = await fetchBytes(url, 2 * 1024 * 1024, 3500);
    if (data) {
      const rows = JSON.parse(data.buf.toString('utf8'));
      if (Array.isArray(rows)) items = rows.filter(r => r && validHdIconItem(r.type, r.name)).slice(0, 120);
    }
  } catch { items = []; }
  searchCache.set(key, { at: Date.now(), items });
  return items;
}

// Dockter 本地图标库：自制图标按语义文件名暴露在 /api/v1/icons/local/<name>（公开只读，无需凭据）。
// 按关键词直接探测 <keyword>.svg/.png/.webp/.ico，命中即止。
async function fetchDockterIcon(keyword, detectExt) {
  if (!DOCKTER_ICONS_URL) return null;
  for (const ext of ['svg', 'png', 'webp', 'ico']) {
    const name = `${keyword}.${ext}`;
    if (!validHdIconItem('dockter', name)) continue;
    const file = await fetchBytes(dockterIconUrl(name), MAX_BYTES, 2500);
    if (!file) continue;
    const realExt = detectExt(file.buf);
    if (realExt) return { buf: file.buf, ext: realExt, item: { type: 'dockter', name }, score: 114 };
  }
  return null;
}

function normalizeToken(raw) {
  return String(raw || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .replace(/[-_](v?\d{1,3})$/, '').replace(/-+/g, '-');
}

// 从应用标题、容器名、镜像名、URL 中提炼可用于图标库检索的关键词（按可信度排序）。
export function iconKeywords(hints = []) {
  const out = [];
  const add = raw => {
    const token = normalizeToken(raw);
    if (token.length < 3 || token.length > 48 || STOP_WORDS.has(token)) return;
    if (!out.includes(token)) out.push(token);
    for (const part of token.split('-')) {
      if (part.length >= 3 && !STOP_WORDS.has(part) && !out.includes(part)) out.push(part);
    }
  };
  for (const hint of hints) {
    if (typeof hint !== 'string' || !hint) continue;
    if (/^https?:\/\//i.test(hint)) {
      try {
        const u = new URL(hint);
        const host = u.hostname.toLowerCase();
        if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host !== 'localhost') {
          add(host.split('.')[0]);
        }
        for (const seg of u.pathname.split('/').filter(Boolean).slice(0, 2)) add(seg);
      } catch {}
      continue;
    }
    if (hint.includes('/')) {
      // 镜像名：registry/repo:tag → 取末段仓库名
      const repo = hint.split('/').pop().split(':')[0];
      add(repo);
    } else {
      add(hint);
    }
  }
  return out.slice(0, 6);
}

function scoreItem(item, keyword, priority) {
  const stem = item.name.replace(/\.(png|webp|jpe?g|svg|ico)$/i, '').toLowerCase().replace(/[-_]\d+$/, '');
  const kw = keyword.toLowerCase();
  let score = 0;
  if (stem === kw) score = 100;
  else if (stem.startsWith(kw + '-') || stem.startsWith(kw)) score = 82;
  else if (stem.includes(kw)) score = 55;
  else return 0;
  score += item.type === 'svg' ? 6 : item.type === 'border-radius' || item.type === 'dockter' ? 4 : 2;
  score += Math.max(0, 10 - priority * 2);
  return score;
}

// 返回 { buf, ext, item, score }；找不到或匹配度不足时返回 null。
export async function pickHdIcon(hints, { detectExt, minScore = 50, maxFetch = 3 } = {}) {
  if (!hdIconsEnabled || typeof detectExt !== 'function') return null;
  const keywords = iconKeywords(hints);
  if (!keywords.length) return null;
  const ranked = new Map();
  const consider = (item, keyword, priority) => {
    const score = scoreItem(item, keyword, priority);
    if (!score || score < minScore) return;
    const key = `${item.type}/${item.name}`;
    if (!ranked.has(key) || ranked.get(key).score < score) ranked.set(key, { item, score });
  };
  for (let i = 0; i < Math.min(keywords.length, 4); i++) {
    for (const item of await searchHdIcons(keywords[i])) consider(item, keywords[i], i);
  }
  const candidates = [...ranked.values()].sort((a, b) => b.score - a.score).slice(0, maxFetch);
  for (const { item, score } of candidates) {
    const file = await fetchBytes(hdIconUrl(item.type, item.name), MAX_BYTES, 4000);
    if (!file) continue;
    const ext = detectExt(file.buf);
    if (ext) return { buf: file.buf, ext, item, score };
  }
  // 二级兜底：HD-Icons 未命中时，尝试 Dockter 本地图标库里的自制语义图标。
  for (const keyword of keywords.slice(0, 4)) {
    const hit = await fetchDockterIcon(keyword, detectExt);
    if (hit) return hit;
  }
  return null;
}
