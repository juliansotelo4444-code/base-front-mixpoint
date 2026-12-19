import axios from 'axios';
import {
    isNetworkFailure,
    isOfflineCacheableGet,
    isOfflineQueueableMutation,
    mirrorGetResponse,
    resolveOfflineGet,
    applyOptimisticMutationAndEnqueue
} from '../services/offlineSyncService';

// En red local, cada empleado abre el frontend desde su navegador apuntando
// a la IP del servidor. El backend corre en el puerto 4000 de esa misma PC.
const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:4000/api`;

const client = axios.create({
    baseURL: API_URL,
    timeout: 15000
});

function hasSkipOfflineHeader(headers) {
    if (!headers) return false;
    if (typeof headers.get === 'function') {
        return Boolean(headers.get('x-skip-offline-queue'));
    }
    return Boolean(headers['x-skip-offline-queue'] || headers['X-Skip-Offline-Queue']);
}

client.interceptors.request.use((config) => {
    const token = localStorage.getItem('token');
    if (token) {
        if (typeof config.headers?.set === 'function') {
            config.headers.set('Authorization', `Bearer ${token}`);
        } else {
            config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
        }
    }

    const method = String(config.method || 'get').toLowerCase();
    const skipOffline = hasSkipOfflineHeader(config.headers);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;

    if (offline && !skipOffline) {
        if (method === 'get' && isOfflineCacheableGet(config.url)) {
            config.adapter = async (cfg) => {
                const cached = await resolveOfflineGet(cfg.url, cfg.params);
                if (cached === undefined) {
                    const netErr = new Error('Sin conexión y sin copia local disponible.');
                    netErr.code = 'ERR_NETWORK';
                    netErr.config = cfg;
                    throw netErr;
                }
                return {
                    data: cached,
                    status: 200,
                    statusText: 'OK (Offline Cache)',
                    headers: {},
                    config: cfg,
                    fromOfflineCache: true
                };
            };
        } else if (isOfflineQueueableMutation(method, config.url)) {
            config.adapter = async (cfg) => {
                const data = await applyOptimisticMutationAndEnqueue({
                    method,
                    url: cfg.url,
                    data: cfg.data
                });
                return {
                    data,
                    status: 202,
                    statusText: 'Accepted (Offline Queue)',
                    headers: {},
                    config: cfg,
                    fromOfflineQueue: true
                };
            };
        }
    }

    return config;
});

client.interceptors.response.use(
    (res) => {
        const method = String(res.config?.method || 'get').toLowerCase();
        if (method === 'get' && !res.fromOfflineCache && isOfflineCacheableGet(res.config?.url)) {
            mirrorGetResponse(res.config.url, res.config.params, res.data).catch(() => {});
        }
        return res;
    },
    async (err) => {
        if (err.response?.status === 401) {
            localStorage.removeItem('token');
            localStorage.removeItem('usuario');
            localStorage.removeItem('login_time');
            if (window.location.pathname !== '/login') window.location.href = '/login';
            return Promise.reject(err);
        }

        const cfg = err.config;
        const method = String(cfg?.method || 'get').toLowerCase();
        const skipOffline = hasSkipOfflineHeader(cfg?.headers);

        if (cfg && !skipOffline && isNetworkFailure(err)) {
            if (method === 'get' && isOfflineCacheableGet(cfg.url)) {
                try {
                    const cached = await resolveOfflineGet(cfg.url, cfg.params);
                    if (cached !== undefined) {
                        return {
                            data: cached,
                            status: 200,
                            statusText: 'OK (Offline Fallback)',
                            headers: {},
                            config: cfg,
                            fromOfflineCache: true
                        };
                    }
                } catch {
                    // Continuar con rechazo original si falla IndexedDB
                }
            } else if (isOfflineQueueableMutation(method, cfg.url)) {
                try {
                    const data = await applyOptimisticMutationAndEnqueue({
                        method,
                        url: cfg.url,
                        data: cfg.data
                    });
                    return {
                        data,
                        status: 202,
                        statusText: 'Accepted (Offline Fallback Queue)',
                        headers: {},
                        config: cfg,
                        fromOfflineQueue: true
                    };
                } catch {
                    // Continuar con rechazo original
                }
            }
        }

        return Promise.reject(err);
    }
);

export default client;
