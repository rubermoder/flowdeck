import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function fileFor(directory) {
  return join(directory, 'calendar-events.json');
}

async function readEvents(directory) {
  try {
    const raw = JSON.parse(await readFile(fileFor(directory), 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function writeEvents(directory, events) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = fileFor(directory);
  const tmp = file + '.' + randomBytes(4).toString('hex') + '.tmp';
  await writeFile(tmp, JSON.stringify(events, null, 2) + '\n', { mode: 0o600 });
  await rename(tmp, file);
}

function monthBounds(month) {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split('-').map(Number);
  const start = Date.UTC(y, m - 1, 1) - 8 * 3600_000 - 86400_000;
  const end = Date.UTC(y, m, 1) - 8 * 3600_000 + 86400_000;
  return { start, end };
}

export async function handleCalendar(directory, month, input) {
  let events = await readEvents(directory);
  if (input) {
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 512) : '';
    const start = Number(input.start);
    const end = Number(input.end);
    const allDay = Boolean(input.allDay);
    if (!title || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      throw Object.assign(Error('请填写标题，结束时间需晚于开始时间。'), { status: 400, expose: true });
    }
    if (input.id) {
      const idx = events.findIndex(e => e.id === input.id);
      if (idx >= 0) {
        events[idx] = {
          ...events[idx],
          title,
          start,
          end,
          allDay,
          version: randomBytes(6).toString('hex'),
        };
      } else {
        events.push({
          id: input.id,
          version: randomBytes(6).toString('hex'),
          title,
          source: '默认日历',
          editable: true,
          start,
          end,
          allDay,
        });
      }
    } else {
      events.push({
        id: 'ev-' + randomBytes(8).toString('hex'),
        version: randomBytes(6).toString('hex'),
        title,
        source: '默认日历',
        editable: true,
        start,
        end,
        allDay,
      });
    }
    await writeEvents(directory, events);
  }
  const bounds = monthBounds(month);
  const visible = bounds
    ? events.filter(e => e.start < bounds.end && e.end > bounds.start)
    : events;
  return {
    events: visible,
    calendars: 1,
    lists: 1,
    lastSync: Date.now(),
  };
}
