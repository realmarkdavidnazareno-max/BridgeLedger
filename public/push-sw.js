/* eslint-disable no-restricted-globals */
// Background Web Push & notification-click handler imported by the Workbox service worker.

self.addEventListener('push', (event) => {
  if (!event) return;

  let payload = {
    title: 'Corridor Circle',
    body: 'Someone sent you a message in Corridor Circle.',
    url: '/?tab=community&subTab=messages',
    tag: 'corridor-circle-message',
    kind: 'dm',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.title === 'string' && parsed.title.trim()) {
          payload.title = parsed.title.trim().slice(0, 80);
        }
        if (typeof parsed.body === 'string' && parsed.body.trim()) {
          payload.body = parsed.body.trim().slice(0, 160);
        }
        if (typeof parsed.url === 'string' && parsed.url.startsWith('/')) {
          payload.url = parsed.url;
        }
        if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
          payload.tag = parsed.tag.trim().slice(0, 80);
        }
        if (typeof parsed.kind === 'string') {
          payload.kind = parsed.kind;
        }
      }
    }
  } catch {
    try {
      const fallbackText = event.data ? event.data.text() : '';
      if (fallbackText && typeof fallbackText === 'string') {
        payload.body = fallbackText.trim().slice(0, 160) || payload.body;
      }
    } catch {
      // Use default payload
    }
  }

  const work = (async () => {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    const hasFocusedVisibleClient = windowClients.some(
      (client) => client.focused && client.visibilityState === 'visible'
    );

    // When user already has the app actively open on screen, let native in-app banners handle alerts
    // so Chrome popups never cover the active screen; always show OS push notification when backgrounded/closed.
    if (hasFocusedVisibleClient && payload.kind !== 'test') {
      return;
    }

    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      vibrate: [140, 70, 140],
      actions: [{ action: 'open', title: 'Open BudgetLedger' }],
      data: {
        url: payload.url,
      },
    });
  })();

  event.waitUntil(work);
});

self.addEventListener('notificationclick', (event) => {
  if (!event || !event.notification) return;
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/?tab=community&subTab=messages';
  const safePath = rawUrl.startsWith('/') ? rawUrl : '/?tab=community&subTab=messages';
  const targetUrl = new URL(safePath, self.location.origin).href;

  const openOrFocus = (async () => {
    const windowClients = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });

    for (const client of windowClients) {
      if ('focus' in client) {
        try {
          await client.focus();
        } catch {
          // Ignore focus errors
        }
        try {
          client.postMessage({
            type: 'CORRIDOR_PUSH_OPEN',
            url: safePath,
          });
        } catch {
          // Ignore postMessage failure
        }
        if ('navigate' in client && typeof client.navigate === 'function') {
          try {
            await client.navigate(targetUrl);
          } catch {
            // PostMessage above still handles SPA route switching
          }
        }
        return;
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })();

  event.waitUntil(openOrFocus);
});
