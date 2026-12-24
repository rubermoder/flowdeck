#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { publishWorkbenchMessage } from '../server/messages.mjs';

try {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      token: { type: 'string' },
      data: { type: 'string' },
      source: { type: 'string', default: 'CLI' },
      title: { type: 'string' },
      kind: { type: 'string' },
      'group-type': { type: 'string' },
      'group-id': { type: 'string' },
      'group-title': { type: 'string' },
      attach: { type: 'string', multiple: true },
    },
  });

  if (!values.title) throw Error('Usage: node scripts/notify.mjs --title "Title" [--source "CI"] [--url http://localhost:3800] < body.md');

  let text = '';
  if (!process.stdin.isTTY) {
    process.stdin.setEncoding('utf8');
    for await (const chunk of process.stdin) {
      text += chunk;
      if (text.length > 50000) throw Error('Message body exceeds 50 KB limit.');
    }
  }

  const group = values['group-type'] || values['group-id'] || values['group-title']
    ? { type: values['group-type'] || 'task', id: values['group-id'] || 'default', title: values['group-title'] }
    : undefined;

  const endpoint = values.url || process.env.DESKFLOW_URL;
  if (endpoint) {
    const token = values.token || process.env.DESKFLOW_WEBHOOK_TOKEN || '';
    const res = await fetch(endpoint.replace(/\/$/, '') + '/api/workbench/messages/publish', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ source: values.source, title: values.title, text, kind: values.kind, group }),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || `HTTP ${res.status}`);
    process.stdout.write(JSON.stringify(result) + '\n');
  } else {
    const dataDir = resolve(values.data || process.env.DESKFLOW_DATA || './data');
    const id = await publishWorkbenchMessage(dataDir, {
      recipient: 'owner',
      source: values.source,
      title: values.title,
      text,
      kind: values.kind,
      group,
      files: values.attach || [],
    });
    process.stdout.write(JSON.stringify({ id }) + '\n');
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
