import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { sendWorkbenchPush } from './push.mjs';

const idPattern = /^\d{13}-[a-f0-9]{24}$/;
const prefix = '/api/workbench/messages';
const fileTypes = {
  '.png': ['image', 'image/png', head => head.toString('hex', 0, 8) === '89504e470d0a1a0a'],
  '.jpg': ['image', 'image/jpeg', head => head.toString('hex', 0, 3) === 'ffd8ff'],
  '.webp': ['image', 'image/webp', head => head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP'],
  '.gif': ['image', 'image/gif', head => /^GIF8[79]a$/.test(head.toString('ascii', 0, 6))],
  '.mp4': ['video', 'video/mp4', head => head.toString('ascii', 4, 8) === 'ftyp'],
  '.webm': ['video', 'video/webm', head => head.toString('hex', 0, 4) === '1a45dfa3'],
  '.wav': ['audio', 'audio/wav', head => head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE'],
  '.mp3': ['audio', 'audio/mpeg', head => head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 255 && (head[1] & 224) === 224)],
};

const inbox = (directory, account) => join(directory, 'messages', createHash('sha256').update(account).digest('hex'));
const ifMissing = fallback => error => { if (error.code === 'ENOENT') return fallback; throw error; };
const readJson = path => readFile(path, 'utf8').then(JSON.parse);
const readMessage = (root, id) => readJson(join(root, id, 'message.json')).catch(ifMissing(null));

export async function reminderMessage(directory, account, id) {
  if (typeof id !== 'string' || !idPattern.test(id)) return null;
  const item = await readMessage(inbox(directory, account), id);
  if (item?.source !== '工作台待办' || item.group?.type !== 'task' || !item.group.id?.startsWith('todo-')) return null;
  const key = item.group.id.slice(5), at = Number(id.slice(0, 13));
  if (id !== at + '-' + createHash('sha256').update(key + ':' + at).digest('hex').slice(0, 24)) return null;
  return { key, at, text: item.text };
}

const groupTypes = ['task', 'project', 'session', 'topic'];
const messageKinds = ['notice', 'report', 'alert', 'file'];
function inboxGroup(item){
  const group=item.group;
  if(item.source==='工作台待办'&&(item.title==='待办提醒'||group?.id?.startsWith('todo-')))
    return {type:'task',key:'category:todo-reminder',title:'待办提醒'};
  if(group)return {...group,key:group.type+':'+group.id};
  return {type:'topic',key:'title:'+JSON.stringify([item.source,item.title.trim().replace(/\s+/g,' ')]),title:item.title};
}
const groupKey=item=>inboxGroup(item).key;

export async function publishWorkbenchMessage(directory, { recipient = 'owner', source, title, text = '', files = [], kind, icon, group }, deliveryId) {
  source = source?.trim();
  title = title?.trim();
  text = (text ?? '').trim();
  if (!source || source.length > 60 || !title || title.length > 150 || text.length > 50000 || files.length > 8 || (!text && !files.length)) {
    throw Error('请提供来源、标题以及正文或附件。');
  }
  if (kind !== undefined && !messageKinds.includes(kind)) throw Error('消息类型无效。');
  if (group && (!groupTypes.includes(group.type) || !/^[a-z0-9][a-z0-9_.:-]{0,127}$/i.test(group.id ?? '')
    || (group.title !== undefined && (!group.title.trim() || group.title.length > 150)))) {
    throw Error('消息分组参数无效。');
  }
  const root = inbox(directory, recipient);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const now = new Date();
  if (deliveryId && !idPattern.test(deliveryId)) throw Error('Invalid delivery id');
  const id = deliveryId || `${now.getTime()}-${randomBytes(12).toString('hex')}`;
  if (deliveryId && await stat(join(root, id)).catch(ifMissing(null))) return id;
  const stage = await mkdtemp(join(root, '.pending-'));
  try {
    const attachments = [];
    for (const file of files) {
      const extension = extname(file).toLowerCase().replace(/^\.jpeg$/, '.jpg');
      const type = Object.hasOwn(fileTypes, extension) ? fileTypes[extension] : null;
      const size = await stat(file);
      const limit = type?.[0] === 'image' ? 20 : 1024;
      if (!size.isFile() || !size.size) throw Error('附件为空或不是普通文件。');
      if (size.size > limit * 1024 * 1024) throw Error(`附件超过单件上限 ${limit} MiB。`);
      const asset = `${attachments.length}${type ? extension : '.bin'}`;
      const copy = join(stage, asset);
      await copyFile(file, copy);
      if (type) {
        const handle = await open(copy, 'r');
        try {
          const head = Buffer.alloc(12);
          await handle.read(head);
          if (!type[2](head)) throw Error('附件内容与文件格式不符。');
        } finally { await handle.close(); }
      }
      attachments.push({ asset, name: basename(file), type: type?.[0] || 'file' });
    }
    const record = {
      id,
      source,
      title,
      text,
      createdAt: now.toISOString(),
      attachments,
      kind: kind ?? (files.length && !text ? 'file' : undefined),
      icon,
      group,
    };
    await writeFile(join(stage, 'message.json'), JSON.stringify(record) + '\n', { mode: 0o600 });
    await rename(stage, join(root, id));
    await sendWorkbenchPush(directory, recipient, record, async () => {
      const [ids, seen] = await Promise.all([readdir(root), readdir(join(root, '.read')).catch(ifMissing([]))]);
      const read = new Set(seen);
      return ids.filter(item => idPattern.test(item) && !read.has(item)).length;
    }).catch(() => {});
    return id;
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}

export function streamPrivateMedia(req, res, filePath, info, headers, reply) {
  const total = info.size;
  const range = req.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) return reply(res, 416, { error: 'Range not satisfiable' });
    const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2]));
    const end = match[2] ? Math.min(total - 1, Number(match[2])) : total - 1;
    if (start > end || start >= total) return reply(res, 416, { error: 'Range not satisfiable' });
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': end - start + 1 });
    if (req.method === 'HEAD') return res.end();
    createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': total });
  if (req.method === 'HEAD') return res.end();
  createReadStream(filePath).pipe(res);
}

function present(item, unread, extra = {}) {
  return {
    id: item.id,
    title: item.title,
    source: item.source,
    text: item.text,
    createdAt: item.createdAt,
    unread,
    kind: item.kind,
    icon: item.icon,
    group: item.group ? { ...item.group, ...extra } : undefined,
    ...(item.source === '工作台待办' && item.group?.type === 'task' && item.group.id?.startsWith('todo-') ? {taskReminder:true, reminderTaskId:item.group.id.slice(5)} : {}),
    attachments: (item.attachments || []).map((a, index) => ({
      name: a.name,
      type: a.type,
      url: `${prefix}/${item.id}/attachments/${index}`,
    })),
  };
}

export async function handleMessages(req, res, { directory, account, url, reply }) {
  const root = inbox(directory, account);
  const path = url.pathname.slice(prefix.length);

  const listIds = async () => {
    const [entries, readEntries] = await Promise.all([
      readdir(root).catch(ifMissing([])),
      readdir(join(root, '.read')).catch(ifMissing([])),
    ]);
    const ids = entries.filter(id => idPattern.test(id)).sort((a, b) => (a < b ? 1 : -1));
    const read = new Set(readEntries);
    return { ids, read };
  };

  if (path === '/summary' && req.method === 'GET') {
    const { ids, read } = await listIds();
    const unreadCount = ids.filter(id => !read.has(id)).length;
    const latestRaw = ids[0] ? await readMessage(root, ids[0]) : null;
    const latest = latestRaw ? { id: latestRaw.id, title: latestRaw.title, createdAt: latestRaw.createdAt, unread: !read.has(latestRaw.id) } : null;
    return reply(res, 200, { unreadCount, latest });
  }

  if ((path === '' || path === '/') && req.method === 'GET') {
    const { ids, read } = await listIds();
    const unreadCount = ids.filter(id => !read.has(id)).length;
    const singleId = url.searchParams.get('id');
    if (singleId) {
      if (!idPattern.test(singleId)) return reply(res, 404, { error: '找不到这条消息。' });
      const item = await readMessage(root, singleId);
      if (!item) return reply(res, 404, { error: '找不到这条消息。' });
      return reply(res, 200, { messages: [present(item, !read.has(item.id))], next: null, unreadCount });
    }

    const before = url.searchParams.get('before');
    const groupTarget = url.searchParams.get('group');
    const viewMode = url.searchParams.get('view');

    if (groupTarget) {
      const anchor = idPattern.test(groupTarget) ? await readMessage(root, groupTarget) : null;
      if (!anchor) return reply(res, 404, { error: '找不到消息分组。' });
      const targetKey = groupKey(anchor);
      const matched = [];
      for (const id of ids) {
        if (before && id >= before) continue;
        const item = await readMessage(root, id);
        if (item && groupKey(item) === targetKey) {
          matched.push(present(item, !read.has(item.id)));
          if (matched.length >= 21) break;
        }
      }
      const next = matched.length > 20 ? matched[19].id : null;
      return reply(res, 200, { messages: matched.slice(0, 20), next, unreadCount });
    }

    if (viewMode === 'groups') {
      const seenGroups = new Map();
      const grouped = [];
      for (const id of ids) {
        const item = await readMessage(root, id);
        if (!item) continue;
        const key = groupKey(item);
        const existing = seenGroups.get(key);
        if (existing) {
          existing.count++;
          if (!read.has(item.id)) existing.unread = true;
        } else {
          const entry = { item, unread: !read.has(item.id), count: 1 };
          seenGroups.set(key, entry);
          grouped.push(entry);
        }
      }
      const filtered = before ? grouped.filter(g => g.item.id < before) : grouped;
      const slice = filtered.slice(0, 20);
      const next = filtered.length > 20 ? slice[slice.length - 1].item.id : null;
      return reply(res, 200, {
        messages: slice.map(({item,unread,count}) => {
          const topic=inboxGroup(item);
          const row=present(item,unread);
          if(!item.group&&!topic.key.startsWith('category:')&&count===1)return row;
          return {...row,group:{...topic,count}};
        }),
        next,
        unreadCount,
      });
    }

    const filtered = before ? ids.filter(id => id < before) : ids;
    const pageIds = filtered.slice(0, 20);
    const items = (await Promise.all(pageIds.map(id => readMessage(root, id)))).filter(Boolean);
    const next = filtered.length > 20 ? pageIds[pageIds.length - 1] : null;
    return reply(res, 200, { messages: items.map(i => present(i, !read.has(i.id))), next, unreadCount });
  }

  if (path === '/read' && req.method === 'POST') {
    let input = {};
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    } catch { return reply(res, 400, { error: '请求格式无效。' }); }
    const readDir = join(root, '.read');
    await mkdir(readDir, { recursive: true, mode: 0o700 });
    const { ids } = await listIds();
    const targets = input.all ? ids : (idPattern.test(input.id) ? [input.id] : []);
    await Promise.all(targets.map(id => writeFile(join(readDir, id), '', { mode: 0o600 }).catch(() => {})));
    const { ids: afterIds, read: afterRead } = await listIds();
    return reply(res, 200, { unreadCount: afterIds.filter(id => !afterRead.has(id)).length });
  }

  const removeMatch = /^\/([^/]+)$/.exec(path);
  if (removeMatch && req.method === 'DELETE') {
    const id = removeMatch[1];
    if (!idPattern.test(id)) return reply(res, 404, { error: '未找到此消息。' });
    const target = await readMessage(root, id);
    if (!target) return reply(res, 404, { error: '未找到此消息。' });
    const scope = url.searchParams.get('scope');
    if (scope !== null && scope !== 'group') return reply(res, 400, { error: '无效的删除范围。' });
    let toDelete = [id];
    if (scope === 'group') {
      const targetKey = groupKey(target);
      const { ids } = await listIds();
      const matched = [];
      for (const itemId of ids) {
        const item = await readMessage(root, itemId);
        if (item && groupKey(item) === targetKey) matched.push(item.id);
      }
      toDelete = matched.length ? matched : [id];
    }
    const readDir = join(root, '.read');
    await Promise.all(toDelete.map(async msgId => {
      await rm(join(root, msgId), { recursive: true, force: true });
      await rm(join(readDir, msgId), { force: true });
    }));
    const { ids: afterIds, read: afterRead } = await listIds();
    return reply(res, 200, {
      deletedIds: toDelete,
      deletedCount: toDelete.length,
      unreadCount: afterIds.filter(itemId => !afterRead.has(itemId)).length,
    });
  }

  const attachMatch = /^\/(\d{13}-[a-f0-9]{24})\/attachments\/(\d+)$/.exec(path);
  if (attachMatch && ['GET', 'HEAD'].includes(req.method)) {
    const [, msgId, idxStr] = attachMatch;
    const item = await readMessage(root, msgId);
    const att = item?.attachments?.[Number(idxStr)];
    if (!att) return reply(res, 404, { error: '未找到附件。' });
    const full = join(root, msgId, att.asset);
    const info = await stat(full).catch(ifMissing(null));
    if (!info?.isFile()) return reply(res, 404, { error: '未找到附件。' });
    const ext = extname(att.asset).toLowerCase();
    const contentType = fileTypes[ext]?.[1] || 'application/octet-stream';
    const download = url.searchParams.get('download') === '1';
    return streamPrivateMedia(req, res, full, info, {
      'content-type': contentType,
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(att.name)}`,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    }, reply);
  }

  return reply(res, 404, { error: '未找到消息接口。' });
}
