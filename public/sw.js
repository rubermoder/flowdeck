const inbox = '/?messages=1';
const messageId = value => typeof value === 'string' && /^\d{13}-[a-f0-9]{24}$/.test(value) ? value : null;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() || {}; } catch {}
  const title = typeof message.title === 'string' ? message.title : 'FlowDeck 新消息';
  const body = typeof message.body === 'string' ? message.body : '打开工作台查看消息。';
  const notification = self.registration.showNotification(title, {
    body,
    icon: '/favicon.svg',
    ...(message.taskReminder ? { actions: [{ action: 'complete', title: '完成' }, { action: 'later', title: '10 分钟后提醒' }] } : {}),
    ...(messageId(message.tag) ? { tag: message.tag, data: { messageId: message.tag } } : {}),
  });
  const count = Number(message.count);
  const badge = Number.isSafeInteger(count) && count > 0 && self.navigator.setAppBadge
    ? self.navigator.setAppBadge(count).catch(() => {}) : Promise.resolve();
  event.waitUntil(Promise.all([notification, badge]));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(inbox, self.location.origin);
    const id = messageId(event.notification.data?.messageId) ?? messageId(event.notification.tag);
    if (id) target.searchParams.set('message', id);
    if (id && ['complete', 'later'].includes(event.action)) {
      try {
        const api = '/api/workbench';
        const meta = await fetch(api, { cache: 'no-store' }).then(r => r.json());
        if (meta.preferencesToken) {
          const saved = await fetch(api + '/preferences/reminder', {
            method: 'PUT',
            headers: { 'content-type': 'application/json', 'x-resource-token': meta.preferencesToken },
            body: JSON.stringify({ message: id, action: event.action }),
          });
          if (saved.ok) {
            const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            tabs.forEach(tab => tab.postMessage({ type: 'desk-task-changed' }));
            return;
          }
        }
      } catch {}
    }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => client.url === target.href);
    if (existing) { await existing.focus(); return; }
    const home = windows.find(client => new URL(client.url).pathname === target.pathname);
    if (home) {
      try {
        const destination = await home.navigate(target.href);
        if (destination) { await destination.focus(); return; }
      } catch {}
    }
    await self.clients.openWindow(target.href);
  })());
});
