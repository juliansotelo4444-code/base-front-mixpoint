/* Service Worker para Mix Point PWA y Web Push en celulares */

self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('push', (event) => {
    let data = {};
    if (event.data) {
        try {
            data = event.data.json();
        } catch {
            data = { titulo: 'Mix Point', mensaje: event.data.text() };
        }
    }

    const titulo = data.titulo || 'Mix Point · Alerta';
    const opciones = {
        body: data.mensaje || '',
        icon: data.icon || '/logo-mixpoint.png',
        badge: data.badge || '/logo-mixpoint.png',
        vibrate: [200, 100, 200],
        tag: data.tag || 'mixpoint',
        renotify: true,
        data: {
            url: data.url || '/'
        }
    };

    event.waitUntil(self.registration.showNotification(titulo, opciones));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const rutaDestino = event.notification?.data?.url || '/';
    const urlAbsoluta = new URL(rutaDestino, self.location.origin).href;

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((lista) => {
            for (const client of lista) {
                if ('focus' in client) {
                    if (client.url !== urlAbsoluta && 'navigate' in client) {
                        client.navigate(urlAbsoluta).catch(() => {});
                    }
                    return client.focus();
                }
            }
            if (self.clients.openWindow) {
                return self.clients.openWindow(urlAbsoluta);
            }
            return undefined;
        })
    );
});
