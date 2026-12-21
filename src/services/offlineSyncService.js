import {
    localDb,
    mirrorOrders,
    mirrorOrderDetail,
    getLocalOrders,
    getLocalOrderById,
    applyOptimisticOrderUpdate,
    insertOptimisticOrder,
    replaceTempOrder,
    clearOrderPendingFlag,
    mirrorProducts,
    getLocalProducts,
    mirrorCustomers,
    getLocalCustomers,
    insertOptimisticCustomer,
    setMeta,
    getMeta,
    enqueueSyncMutation,
    notifyOfflineSyncChanged
} from '../db/localDb';
import { syncPendingEntregas } from '../utils/offlineQueue';

const ESTADO_NORMALIZE = {
    PENDIENTE: 'pendiente',
    LISTO: 'en_camino',
    EN_PREPARACION: 'en_preparacion',
    ARMANDO: 'en_preparacion',
    ESPERANDO_PAGO: 'esperando_pago',
    EN_CAMINO: 'en_camino',
    ENTREGADO: 'entregado',
    FACTURADO: 'facturado',
    CANCELADO: 'cancelado',
    ANULADO: 'anulado'
};

function cleanPath(rawUrl) {
    if (!rawUrl) return '';
    const withoutOrigin = String(rawUrl).replace(/^https?:\/\/[^/]+/i, '');
    const pathOnly = withoutOrigin.split('?')[0];
    return pathOnly.startsWith('/api/') ? pathOnly.slice(4) : pathOnly;
}

function normalizeEstado(estado) {
    if (!estado) return estado;
    const upper = String(estado).trim().toUpperCase();
    return ESTADO_NORMALIZE[upper] || String(estado).trim().toLowerCase();
}

export function isNetworkFailure(err) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (!err) return false;
    if (err.response) return false;
    const code = err.code || '';
    const msg = String(err.message || '');
    return (
        code === 'ERR_NETWORK' ||
        code === 'ECONNABORTED' ||
        code === 'ERR_INTERNET_DISCONNECTED' ||
        /network error|failed to fetch|timeout|load failed/i.test(msg)
    );
}

export function isOfflineCacheableGet(url) {
    const path = cleanPath(url);
    return (
        path === '/remitos' ||
        /^\/remitos\/-?\d+$/.test(path) ||
        path === '/deposito/kanban' ||
        path === '/productos' ||
        path === '/clientes' ||
        path === '/usuarios/equipo' ||
        path === '/rutas-predeterminadas'
    );
}

export function isOfflineQueueableMutation(method, url) {
    const m = String(method || '').toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(m)) return false;
    const path = cleanPath(url);
    if (!path) return false;

    const skipPrefixes = [
        '/auth/',
        '/ia/',
        '/mercadopago/',
        '/notificaciones/push/',
        '/integraciones/'
    ];
    if (skipPrefixes.some((p) => path.startsWith(p))) return false;
    if (path === '/remitos/hoja-de-ruta' || path === '/remitos/salida-materiales' || path === '/remitos/marcar-entregados-lote') return false;
    return true;
}

function buildKanbanFromOrders(orders) {
    const columnas = { pendiente: [], armando: [], listo: [] };
    const activos = orders
        .filter((p) => !['entregado', 'facturado', 'cancelado', 'anulado'].includes(p.estado))
        .sort((a, b) => {
            const fa = String(a.fecha || '');
            const fb = String(b.fecha || '');
            if (fa !== fb) return fa.localeCompare(fb);
            return Number(a.id) - Number(b.id);
        });

    for (const p of activos) {
        if (
            p.estado === 'en_preparacion' ||
            (p.operario_asignado_id && p.estado !== 'en_camino')
        ) {
            columnas.armando.push(p);
        } else if (p.estado === 'en_camino') {
            columnas.listo.push(p);
        } else {
            columnas.pendiente.push(p);
        }
    }

    return { columnas, offline: true };
}

export async function mirrorGetResponse(url, _params, data) {
    const path = cleanPath(url);
    if (data === undefined || data === null) return;

    if (path === '/remitos' && Array.isArray(data)) {
        await mirrorOrders(data);
        return;
    }

    if (/^\/remitos\/\d+$/.test(path) && typeof data === 'object') {
        await mirrorOrderDetail(data);
        return;
    }

    if (path === '/deposito/kanban' && data?.columnas) {
        const flat = [
            ...(Array.isArray(data.columnas.pendiente) ? data.columnas.pendiente : []),
            ...(Array.isArray(data.columnas.armando) ? data.columnas.armando : []),
            ...(Array.isArray(data.columnas.listo) ? data.columnas.listo : [])
        ];
        await mirrorOrders(flat);
        await setMeta('kanban_snapshot', { updatedAt: new Date().toISOString(), count: flat.length });
        return;
    }

    if (path === '/productos' && Array.isArray(data)) {
        await mirrorProducts(data);
        return;
    }

    if (path === '/clientes' && Array.isArray(data)) {
        await mirrorCustomers(data);
        return;
    }

    if (path === '/usuarios/equipo' && Array.isArray(data)) {
        await setMeta('equipo', data);
        return;
    }

    if (path === '/rutas-predeterminadas' && Array.isArray(data)) {
        await setMeta('rutas_predeterminadas', data);
    }
}

export async function resolveOfflineGet(url, params = {}) {
    const path = cleanPath(url);

    if (path === '/remitos') {
        return getLocalOrders(params);
    }

    const detailMatch = path.match(/^\/remitos\/(-?\d+)$/);
    if (detailMatch) {
        const order = await getLocalOrderById(Number(detailMatch[1]));
        return order ?? undefined;
    }

    if (path === '/deposito/kanban') {
        const all = await localDb.orders.toArray();
        return buildKanbanFromOrders(all);
    }

    if (path === '/productos') {
        return getLocalProducts(params);
    }

    if (path === '/clientes') {
        return getLocalCustomers(params);
    }

    if (path === '/usuarios/equipo') {
        return (await getMeta('equipo')) || [];
    }

    if (path === '/rutas-predeterminadas') {
        return (await getMeta('rutas_predeterminadas')) || [];
    }

    return undefined;
}

function parsePayload(raw) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch {
            return raw;
        }
    }
    return raw;
}

async function resolveDriverName(driverId) {
    if (!driverId) return null;
    const equipo = (await getMeta('equipo')) || [];
    const found = equipo.find((u) => Number(u.id) === Number(driverId));
    return found?.nombre || null;
}

export async function applyOptimisticMutationAndEnqueue({ method, url, data }) {
    const m = String(method || 'POST').toUpperCase();
    const path = cleanPath(url);
    const payload = parsePayload(data);
    let responseData = { ok: true, _offlineQueued: true };
    let localTempId = null;
    let entityType = null;
    let entityId = null;
    let label = `${m} ${path}`;

    // 1. Crear remito offline
    if (m === 'POST' && path === '/remitos') {
        const tempId = -Date.now();
        localTempId = tempId;
        entityType = 'order';
        entityId = tempId;
        label = 'Crear remito';

        const cliente = payload?.cliente_id
            ? await localDb.customers.get(Number(payload.cliente_id))
            : null;
        const allProducts = await localDb.products.toArray();
        const prodMap = new Map(allProducts.map((p) => [Number(p.id), p]));

        const items = Array.isArray(payload?.items)
            ? payload.items.map((it, idx) => {
                const prod = prodMap.get(Number(it.producto_id));
                const cant = Number(it.cantidad) || 0;
                const pu = Number(it.precio_unitario) || 0;
                return {
                    id: -(Date.now() + idx + 1),
                    producto_id: Number(it.producto_id),
                    producto_nombre: prod?.nombre || `Producto #${it.producto_id}`,
                    producto_codigo: prod?.codigo || '',
                    cantidad: cant,
                    unidad_medida: it.unidad_medida || prod?.unidad_medida || 'kg',
                    precio_unitario: pu,
                    subtotal: Math.round(cant * pu * 100) / 100
                };
            })
            : [];

        const subtotal = items.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);
        const descPct = Number(payload?.descuento_porcentaje) || 0;
        const descMonto = Number(payload?.descuento_monto) || Math.round(subtotal * (descPct / 100) * 100) / 100;
        const total = Math.max(0, Math.round((subtotal - descMonto) * 100) / 100);

        const tempOrder = await insertOptimisticOrder({
            id: tempId,
            numero: `OFF-${String(Date.now()).slice(-5)}`,
            cliente_id: payload?.cliente_id ? Number(payload.cliente_id) : null,
            cliente_nombre: cliente?.razon_social || 'Cliente (offline)',
            cliente_telefono: cliente?.telefono || '',
            cliente_direccion: cliente?.direccion || '',
            cliente_localidad: cliente?.localidad || '',
            direccion_entrega: payload?.direccion_entrega || cliente?.direccion || '',
            fecha: payload?.fecha || new Date().toISOString().slice(0, 10),
            estado: 'pendiente',
            estado_pago: 'pendiente',
            pago_validado: false,
            transportista: payload?.transportista || '',
            bultos: Number(payload?.bultos) || 1,
            peso_kg: Number(payload?.peso_kg) || 0,
            observaciones: payload?.observaciones || '',
            fecha_entrega_programada: payload?.fecha_entrega_programada || null,
            franja_horaria: payload?.franja_horaria || null,
            horario_entrega: payload?.horario_entrega || null,
            zona_entrega: payload?.zona_entrega || null,
            descuento_porcentaje: descPct,
            descuento_monto: descMonto,
            total,
            items,
            items_cantidad: items.length,
            created_at: new Date().toISOString(),
            _offlineQueued: true
        });
        responseData = tempOrder;
    }

    // 2. Editar remito
    else if (m === 'PUT' && /^\/remitos\/-?\d+$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        label = `Editar remito #${id}`;
        const updated = await applyOptimisticOrderUpdate(id, { ...(payload || {}) });
        responseData = { ...updated, _offlineQueued: true };
    }

    // 3. Cambio de estado
    else if (m === 'PUT' && /^\/remitos\/-?\d+\/estado$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        const nuevoEstado = normalizeEstado(payload?.estado);
        label = `Cambiar estado #${id} -> ${nuevoEstado}`;
        const updated = await applyOptimisticOrderUpdate(id, { estado: nuevoEstado });
        responseData = { ...updated, _offlineQueued: true };
    }

    // 4. Estado de pago
    else if (m === 'PUT' && /^\/remitos\/-?\d+\/estado-pago$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        label = `Estado pago #${id}`;
        const patch = {
            estado_pago: payload?.estado_pago || 'pendiente',
            pago_validado: payload?.estado_pago === 'pagado'
        };
        const updated = await applyOptimisticOrderUpdate(id, patch);
        responseData = { ...updated, _offlineQueued: true };
    }

    // 5. Asignar repartidor
    else if (m === 'PUT' && /^\/remitos\/-?\d+\/repartidor$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        const driverId = payload?.repartidor_asignado_id ?? null;
        const driverName = await resolveDriverName(driverId);
        label = `Asignar chofer #${id}`;
        const updated = await applyOptimisticOrderUpdate(id, {
            repartidor_asignado_id: driverId,
            repartidor_nombre: driverName
        });
        responseData = { ...updated, _offlineQueued: true };
    }

    // 6. Datos de despacho / etiquetas
    else if (m === 'PUT' && /^\/remitos\/-?\d+\/despacho$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        label = `Datos despacho #${id}`;
        const existing = await getLocalOrderById(id);
        const updated = await applyOptimisticOrderUpdate(id, {
            transportista: payload?.transportista ?? existing?.transportista,
            bultos: payload?.bultos ?? existing?.bultos,
            peso_kg: payload?.peso_kg ?? existing?.peso_kg,
            valor_declarado: payload?.valor_declarado ?? existing?.valor_declarado,
            datos_despacho: {
                ...(existing?.datos_despacho || {}),
                ...(payload?.datos_despacho || {})
            }
        });
        responseData = { ...updated, _offlineQueued: true };
    }

    // 7. Programación individual
    else if (m === 'PUT' && /^\/remitos\/-?\d+\/programacion$/.test(path)) {
        const id = Number(path.split('/')[2]);
        entityType = 'order';
        entityId = id;
        label = `Programación #${id}`;
        const patch = { ...payload };
        if ('repartidor_asignado_id' in patch) {
            patch.repartidor_nombre = await resolveDriverName(patch.repartidor_asignado_id);
        }
        const updated = await applyOptimisticOrderUpdate(id, patch);
        responseData = { ...updated, _offlineQueued: true };
    }

    // 8. Programación en lote
    else if (m === 'POST' && path === '/remitos/programar-lote') {
        const ids = Array.isArray(payload?.remito_ids) ? payload.remito_ids : [];
        label = `Programar lote (${ids.length})`;
        const patch = {};
        if (payload?.fecha_entrega_programada !== undefined) patch.fecha_entrega_programada = payload.fecha_entrega_programada;
        if (payload?.franja_horaria !== undefined) patch.franja_horaria = payload.franja_horaria;
        if (payload?.horario_entrega !== undefined) patch.horario_entrega = payload.horario_entrega;
        if (payload?.zona_entrega !== undefined) patch.zona_entrega = payload.zona_entrega;
        if (payload?.ruta_predeterminada_id !== undefined) patch.ruta_predeterminada_id = payload.ruta_predeterminada_id;
        if (payload?.repartidor_asignado_id !== undefined) {
            patch.repartidor_asignado_id = payload.repartidor_asignado_id;
            patch.repartidor_nombre = await resolveDriverName(payload.repartidor_asignado_id);
        }
        for (const id of ids) {
            await applyOptimisticOrderUpdate(id, patch);
        }
        responseData = { ok: true, actualizados: ids.length, _offlineQueued: true };
    }

    // 9. Kanban: mover columna
    else if (m === 'PUT' && /^\/deposito\/remitos\/-?\d+\/mover-columna$/.test(path)) {
        const id = Number(path.split('/')[3]);
        entityType = 'order';
        entityId = id;
        const destino = String(payload?.destino || '').toLowerCase();
        const nuevoEstado =
            destino === 'listo' ? 'en_camino' : destino === 'armando' ? 'en_preparacion' : 'pendiente';
        label = `Kanban #${id} -> ${destino}`;
        const updated = await applyOptimisticOrderUpdate(id, {
            estado: nuevoEstado,
            ...(destino === 'pendiente' ? { operario_asignado_id: null, operario_nombre: null } : {})
        });
        responseData = { ...updated, _offlineQueued: true };
    }

    // 10. Kanban: batch cambiar estado
    else if (m === 'POST' && path === '/deposito/batch/cambiar-estado') {
        const ids = Array.isArray(payload?.remito_ids) ? payload.remito_ids : [];
        const destino = String(payload?.destino || '').toLowerCase();
        const nuevoEstado =
            destino === 'listo' ? 'en_camino' : destino === 'armando' ? 'en_preparacion' : 'pendiente';
        label = `Kanban lote (${ids.length}) -> ${destino}`;
        for (const id of ids) {
            await applyOptimisticOrderUpdate(id, { estado: nuevoEstado });
        }
        responseData = { ok: true, actualizados: ids.length, _offlineQueued: true };
    }

    // 11. Kanban: tomar / liberar pedido
    else if (m === 'POST' && /^\/deposito\/remitos\/-?\d+\/(tomar|liberar)$/.test(path)) {
        const parts = path.split('/');
        const id = Number(parts[3]);
        const accion = parts[4];
        entityType = 'order';
        entityId = id;
        label = `${accion === 'tomar' ? 'Tomar' : 'Liberar'} pedido #${id}`;
        let currentUser = null;
        try {
            currentUser = JSON.parse(localStorage.getItem('usuario') || 'null');
        } catch {
            currentUser = null;
        }
        const patch = accion === 'tomar'
            ? {
                estado: 'en_preparacion',
                operario_asignado_id: currentUser?.id || null,
                operario_nombre: currentUser?.nombre || 'Operario (offline)'
            }
            : {
                estado: 'pendiente',
                operario_asignado_id: null,
                operario_nombre: null
            };
        const updated = await applyOptimisticOrderUpdate(id, patch);
        responseData = { ...updated, _offlineQueued: true };
    }

    // 12. Cliente rápido offline
    else if (m === 'POST' && path === '/clientes/rapido') {
        const tempId = -Date.now();
        localTempId = tempId;
        entityType = 'customer';
        entityId = tempId;
        label = 'Crear cliente rápido';
        const tempCliente = await insertOptimisticCustomer({
            id: tempId,
            ...(payload || {}),
            _offlineQueued: true
        });
        responseData = tempCliente;
    }

    await enqueueSyncMutation({
        method: m,
        url: path,
        payload,
        label,
        localTempId,
        entityType,
        entityId
    });

    return responseData;
}

function substituteTempIdsInValue(value, tempIdMap) {
    if (tempIdMap.size === 0 || value === null || value === undefined) return value;
    if (typeof value === 'number' && tempIdMap.has(value)) {
        return tempIdMap.get(value);
    }
    if (typeof value === 'string') {
        let out = value;
        for (const [tempId, realId] of tempIdMap.entries()) {
            if (out === String(tempId)) return String(realId);
            out = out.replaceAll(String(tempId), String(realId));
        }
        return out;
    }
    if (Array.isArray(value)) {
        return value.map((item) => substituteTempIdsInValue(item, tempIdMap));
    }
    if (typeof value === 'object') {
        const copy = {};
        for (const [k, v] of Object.entries(value)) {
            copy[k] = substituteTempIdsInValue(v, tempIdMap);
        }
        return copy;
    }
    return value;
}

let syncInFlight = null;

export async function processSyncQueue(axiosClient) {
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
        const result = {
            synced: 0,
            failed: 0,
            entregasSynced: 0,
            entregasFailed: 0,
            stoppedByNetwork: false
        };

        const queue = await localDb.syncQueue.orderBy('id').toArray();
        const pending = queue.filter((it) => it.status !== 'failed');
        const tempIdMap = new Map();

        for (const item of pending) {
            const urlResolved = substituteTempIdsInValue(item.url, tempIdMap);
            const payloadResolved = substituteTempIdsInValue(item.payload, tempIdMap);

            try {
                const res = await axiosClient.request({
                    method: item.method,
                    url: urlResolved,
                    data: payloadResolved ?? undefined,
                    headers: { 'x-skip-offline-queue': '1' }
                });

                if (item.localTempId && res?.data?.id !== undefined) {
                    const realId = Number(res.data.id);
                    if (Number.isFinite(realId)) {
                        tempIdMap.set(Number(item.localTempId), realId);
                    }
                    if (item.entityType === 'order') {
                        await replaceTempOrder(item.localTempId, res.data);
                    } else if (item.entityType === 'customer') {
                        await localDb.customers.delete(Number(item.localTempId));
                        await localDb.customers.put({ ...res.data, id: realId, activo: true });
                    }
                } else if (item.entityType === 'order' && item.entityId) {
                    const resolvedEntityId = tempIdMap.get(Number(item.entityId)) || item.entityId;
                    await clearOrderPendingFlag(resolvedEntityId);
                } else if (item.url === '/remitos/programar-lote' && Array.isArray(payloadResolved?.remito_ids)) {
                    for (const oid of payloadResolved.remito_ids) {
                        await clearOrderPendingFlag(oid);
                    }
                } else if (item.url === '/deposito/batch/cambiar-estado' && Array.isArray(payloadResolved?.remito_ids)) {
                    for (const oid of payloadResolved.remito_ids) {
                        await clearOrderPendingFlag(oid);
                    }
                }

                await localDb.syncQueue.delete(item.id);
                result.synced++;
            } catch (err) {
                if (isNetworkFailure(err)) {
                    await localDb.syncQueue.update(item.id, {
                        retries: (Number(item.retries) || 0) + 1,
                        status: 'pending',
                        lastError: err.message || 'Sin conexión'
                    });
                    result.stoppedByNetwork = true;
                    break;
                }

                const status = err.response?.status;
                if (status >= 400 && status < 500) {
                    await localDb.syncQueue.update(item.id, {
                        retries: (Number(item.retries) || 0) + 1,
                        status: 'failed',
                        lastError: err.response?.data?.error || err.message || `Error HTTP ${status}`
                    });
                    result.failed++;
                } else {
                    await localDb.syncQueue.update(item.id, {
                        retries: (Number(item.retries) || 0) + 1,
                        status: 'pending',
                        lastError: err.response?.data?.error || err.message || 'Error temporal del servidor'
                    });
                    result.stoppedByNetwork = true;
                    break;
                }
            }
        }

        // Sincronizar también cola de entregas con foto/cobro (offlineQueue.js)
        if (!result.stoppedByNetwork) {
            try {
                const entRes = await syncPendingEntregas(axiosClient);
                result.entregasSynced = entRes.sincronizadas || 0;
                result.entregasFailed = entRes.fallidas || 0;
            } catch {
                // Silencioso: se reintenta al próximo evento online
            }
        }

        await setMeta('last_sync_at', new Date().toISOString());
        notifyOfflineSyncChanged({ action: 'sync_finished', result });
        return result;
    })();

    try {
        return await syncInFlight;
    } finally {
        syncInFlight = null;
    }
}
