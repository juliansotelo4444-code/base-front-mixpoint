import api from '../services/api';

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i += 1) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

export function soportaPush() {
    return (
        typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window
    );
}

export function esIOSNoInstalado() {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const isStandalone = Boolean(window.navigator.standalone) || window.matchMedia?.('(display-mode: standalone)')?.matches;
    return isIOS && !isStandalone;
}

async function obtenerRegistration() {
    if (!('serviceWorker' in navigator)) return null;
    const existente = await navigator.serviceWorker.getRegistration('/');
    if (existente) return existente;
    await navigator.serviceWorker.register('/sw.js');
    return navigator.serviceWorker.ready;
}

export async function obtenerEstadoPush() {
    const iosRequiereInstalacion = esIOSNoInstalado();
    const compatible = soportaPush();
    if (!compatible) {
        return {
            compatible: false,
            iosRequiereInstalacion,
            permiso: 'unsupported',
            suscripto: false
        };
    }

    const permiso = Notification.permission;
    let suscripto = false;
    try {
        const reg = await obtenerRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        suscripto = Boolean(sub);
    } catch {
        suscripto = false;
    }

    return {
        compatible: true,
        iosRequiereInstalacion,
        permiso,
        suscripto
    };
}

export async function activarNotificacionesPush() {
    if (!soportaPush()) {
        if (esIOSNoInstalado()) {
            throw new Error('En iPhone: primero tocá Compartir → Agregar a pantalla de inicio y abrila desde el ícono.');
        }
        throw new Error('Este navegador no soporta notificaciones push.');
    }

    if (window.location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        throw new Error('Las notificaciones push en el celular requieren conexión segura HTTPS.');
    }

    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
        throw new Error('Permiso de notificaciones denegado. Habilitalo desde la configuración del navegador.');
    }

    const reg = await obtenerRegistration();
    if (!reg) {
        throw new Error('No se pudo inicializar el Service Worker en este navegador.');
    }

    const { publicKey } = await api.get('/notificaciones/push/public-key');
    if (!publicKey) {
        throw new Error('No se pudo obtener la clave VAPID del servidor.');
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
        sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
    }

    await api.post('/notificaciones/push/suscribir', {
        subscription: sub.toJSON()
    });

    return { ok: true, suscripto: true };
}

export async function desactivarNotificacionesPush() {
    if (!('serviceWorker' in navigator)) return { ok: true };
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const endpoint = sub ? sub.endpoint : null;

    if (sub) {
        await sub.unsubscribe().catch(() => {});
    }

    await api.post('/notificaciones/push/desuscribir', { endpoint });
    return { ok: true, suscripto: false };
}

export async function enviarNotificacionPrueba() {
    return api.post('/notificaciones/push/probar');
}
