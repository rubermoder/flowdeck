import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handleMessages, publishWorkbenchMessage } from '../server/messages.mjs';
import { handlePreferences, profileFor } from '../server/preferences.mjs';

test('提醒只能处理当前任务一次，改期后旧消息不再生效', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'deskflow-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const identity = { id: 'owner' };
  const { dir, file, read } = profileFor(directory, identity);
  const at = Math.floor(Date.now() / 60000) * 60000;
  const task = { id: 'sample', text: '阅读', remindAt: at, done: false };
  await mkdir(dir, { recursive: true });
  await writeFile(file, JSON.stringify({ desk: { tasks: [task] } }));
  const message = at + '-' + createHash('sha256').update(task.id + ':' + at).digest('hex').slice(0, 24);
  await publishWorkbenchMessage(directory, {
    source: '工作台待办', title: '待办提醒', text: task.text, group: { type: 'task', id: 'todo-' + task.id },
  }, message);
  const url = new URL('http://localhost/api/workbench/messages?group=' + message);
  const reply = (_, status, body) => ({ status, body });
  const list = await handleMessages({ method: 'GET' }, {}, { directory, account: identity.id, url, reply });
  assert.equal(list.body.messages[0].reminderTaskId, task.id);
  function apply(action) {
    const req = Readable.from([Buffer.from(JSON.stringify({ message, action }))]);
    req.method = 'PUT';
    return handlePreferences(req, {}, { directory, identity, authorized: true, path: '/preferences/reminder', reply });
  }
  assert.equal((await apply('later')).status, 200);
  assert.equal((await apply('complete')).status, 409);
  assert.equal((await read()).desk.tasks[0].done, false);
});
