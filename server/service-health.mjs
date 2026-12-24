import { readFile, statfs } from 'node:fs/promises';
import { join } from 'node:path';

const cache = new Map();

export async function serviceSummary(directory, force = false) {
  const hit = !force && cache.get(directory);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = collect(directory);
  cache.set(directory, { until: Date.now() + 30_000, value });
  try {
    return await value;
  } catch (error) {
    cache.delete(directory);
    throw error;
  }
}

async function collect(directory) {
  const enabled = process.env.DESKFLOW_HEALTH_CHECK !== '0';
  const [volume, list] = await Promise.all([
    statfs(directory).catch(() => ({ blocks: 0, bsize: 1, bavail: 0 })),
    readFile(join(directory, 'workbench.json'), 'utf8').then(JSON.parse).catch(() => ({ tools: [] })),
  ]);
  const queue = [];
  if (enabled) {
    for (const tool of list.tools || []) {
      if (tool.healthCheck === false) continue;
      try {
        const url = new URL(tool.lanUrl || tool.url);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
        url.search = '';
        url.hash = '';
        queue.push({ id: tool.id, url });
      } catch {}
    }
  }
  const checks = [];
  async function worker() {
    while (queue.length) checks.push(await checkEntry(queue.shift()));
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return {
    checks,
    home: [],
    volume: { total: volume.blocks * volume.bsize, free: volume.bavail * volume.bsize },
  };
}

export async function checkEntry({ id, url }) {
  const start = Date.now();
  const signal = AbortSignal.timeout(3500);
  async function probe(method) {
    const result = await fetch(url, { method, redirect: 'manual', signal, credentials: 'omit' });
    await result.body?.cancel();
    return result.status;
  }
  let state = 'error', reason;
  try {
    let status = await probe('HEAD');
    if ([400, 404, 405, 501].includes(status)) status = await probe('GET');
    if (status < 400 || status === 401 || status === 403) state = 'reachable';
    reason = 'HTTP ' + status;
  } catch (error) {
    const code = error.cause?.code ?? error.code;
    reason = signal.aborted ? '响应超时' : ({
      ECONNREFUSED: '连接被拒绝',
      ECONNRESET: '连接中断',
      UND_ERR_SOCKET: '连接中断',
      ENOTFOUND: '域名解析失败',
      EAI_AGAIN: '域名解析超时',
      ETIMEDOUT: '连接超时',
      ENETUNREACH: '网络不可达',
      EHOSTUNREACH: '主机不可达',
      CERT_HAS_EXPIRED: '证书过期',
    })[code] || '连接失败';
  }
  return { id, state, reason, ms: Date.now() - start, at: Date.now() };
}
