import Dexie from 'dexie';

export const OFFLINE_SYNC_EVENT = 'mixpoint-offline-sync-changed';

export const localDb = new Dexie('MixPointLocalDB');

localDb.version(1).stores({
    orders: 'id, numero, estado, cliente_id, fecha, repartidor_asignado_id, zona_entrega, fecha_entrega_programada, updatedAt, _pendingSync',
    products: 'id, codigo, nombre, categoria_id, activo, stock_actual',
    customers: 'id, razon_social, cuit, activo, localidad',
    meta: 'key',
    syncQueue: '++id, method, url, status, createdAt, retries'
});

export function notifyOfflineSyncChanged(detail = {}) {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, { detail }));
}

function parseBooleanFilter(val) {
    if (val === undefined || val === null || val === '') return null;
    if (val === true || val === 1 || val === '1' || val === 'true') return true;
    if (val === false || val === 0 || val === '0' || val === 'false') return false;
    return null;
}

export function normalizeOrderForLocal(order, existing = null) {
    const base = existing ? { ...existing, ...order } : { ...order };
    const id = Number(base.id);
    if (!Number.isFinite(id)) return null;

    const mergedItems = Array.isArray(order?.items)
        ? order.items
        : Array.isArray(existing?.items)
            ? existing.items
            : undefined;

    const datosDespacho = {
        ...(existing?.datos_despacho || {}),
        ...(order?.datos_despacho || {})
    };

    const bultos = Number(base.bultos ?? existing?.bultos ?? 1) || 1;
    const isFragile = Boolean(
        datosDespacho?.fragil ?? base.isFragile ?? existing?.isFragile ?? false
    );
    const deliveryZone = base.zona_entrega ?? base.cliente_localidad ?? existing?.deliveryZone ?? '';
    const deliveryNotes = datosDespacho?.notas ?? base.observaciones ?? existing?.deliveryNotes ?? '';
    const routeOrder = base.orden_entrega ?? existing?.routeOrder ?? null;
    const assignedDriverId = base.repartidor_asignado_id ?? existing?.assignedDriverId ?? null;

    const normalized = {
        ...base,
        id,
        bultos,
        datos_despacho: datosDespacho,
        packagesCount: bultos,
        isFragile,
        deliveryZone,
        deliveryNotes,
        routeOrder,
        assignedDriverId,
        _pendingSync: base._pendingSync ? 1 : 0,
        updatedAt: new Date().toISOString()
    };

    if (mergedItems !== undefined) {
        normalized.items = mergedItems;
    }

    return normalized;
}

export async function mirrorOrders(list) {
    if (!Array.isArray(list) || list.length === 0) return;
    try {
        await localDb.transaction('rw', localDb.orders, async () => {
            const existingList = await localDb.orders.toArray();
            const existingMap = new Map(existingList.map((o) => [Number(o.id), o]));
            const toPut = [];

            for (const raw of list) {
                const id = Number(raw?.id);
                if (!Number.isFinite(id)) continue;
                const existing = existingMap.get(id) || null;
                if (existing && existing._pendingSync === 1) {
                    continue;
                }
                const normalized = normalizeOrderForLocal(raw, existing);
                if (normalized) {
                    normalized._pendingSync = 0;
                    toPut.push(normalized);
                }
            }

            if (toPut.length > 0) {
                await localDb.orders.bulkPut(toPut);
            }
        });
    } catch (err) {
        console.warn('[LocalDB] No se pudieron espejar pedidos:', err?.message || err);
    }
}

export async function mirrorOrderDetail(order) {
    if (!order || order.id === undefined) return;
    try {
        const id = Number(order.id);
        if (!Number.isFinite(id)) return;
        const existing = await localDb.orders.get(id);
        if (existing && existing._pendingSync === 1) return;
        const normalized = normalizeOrderForLocal(order, existing || null);
        if (normalized) {
            normalized._pendingSync = 0;
            await localDb.orders.put(normalized);
        }
    } catch (err) {
        console.warn('[LocalDB] No se pudo guardar detalle del pedido:', err?.message || err);
    }
}

export async function getLocalOrders(params = {}) {
    const all = await localDb.orders.toArray();
    const estado = params?.estado;
    const estadoPago = params?.estado_pago;
    const clienteId = params?.cliente_id ? Number(params.cliente_id) : null;
    const desde = params?.desde ? String(params.desde).slice(0, 10) : '';
    const hasta = params?.hasta ? String(params.hasta).slice(0, 10) : '';
    const repParam = params?.repartidor_asignado_id ?? params?.assignedDriverId ?? params?.assigned_driver_id;

    let currentUserId = null;
    if (repParam === 'mio') {
        try {
            currentUserId = Number(JSON.parse(localStorage.getItem('usuario') || '{}')?.id) || null;
        } catch {
            currentUserId = null;
        }
    }

    const filtered = all.filter((o) => {
        if (estado && o.estado !== estado) return false;
        if (estadoPago && (o.estado_pago || 'pendiente') !== estadoPago) return false;
        if (clienteId && Number(o.cliente_id) !== clienteId) return false;
        if (desde && String(o.fecha || '').slice(0, 10) < desde) return false;
        if (hasta && String(o.fecha || '').slice(0, 10) > hasta) return false;

        if (repParam !== undefined && repParam !== '' && repParam !== 'todos') {
            if (repParam === 'sin_asignar' || repParam === 'null') {
                if (o.repartidor_asignado_id) return false;
            } else if (repParam === 'mio') {
                if (!currentUserId || Number(o.repartidor_asignado_id) !== currentUserId) return false;
            } else {
                const targetId = Number(repParam);
                if (Number.isFinite(targetId) && Number(o.repartidor_asignado_id) !== targetId) return false;
            }
        }
        return true;
    });

    filtered.sort((a, b) => {
        const fa = String(a.fecha || '');
        const fb = String(b.fecha || '');
        if (fa !== fb) return fb.localeCompare(fa);
        return Number(b.id) - Number(a.id);
    });

    return filtered;
}

export async function getLocalOrderById(id) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return null;
    return (await localDb.orders.get(numId)) || null;
}

export async function applyOptimisticOrderUpdate(id, patch) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return null;
    const existing = (await localDb.orders.get(numId)) || { id: numId };
    const normalized = normalizeOrderForLocal(
        { ...existing, ...patch, id: numId, _pendingSync: 1 },
        existing
    );
    await localDb.orders.put(normalized);
    notifyOfflineSyncChanged({ entity: 'order', id: numId });
    return normalized;
}

export async function insertOptimisticOrder(tempOrder) {
    const normalized = normalizeOrderForLocal({ ...tempOrder, _pendingSync: 1 }, null);
    if (!normalized) return null;
    await localDb.orders.put(normalized);
    notifyOfflineSyncChanged({ entity: 'order', id: normalized.id });
    return normalized;
}

export async function replaceTempOrder(tempId, serverOrder) {
    const tId = Number(tempId);
    await localDb.transaction('rw', localDb.orders, async () => {
        const existingTemp = Number.isFinite(tId) ? await localDb.orders.get(tId) : null;
        if (Number.isFinite(tId) && tId < 0) {
            await localDb.orders.delete(tId);
        }
        if (serverOrder && serverOrder.id !== undefined) {
            const normalized = normalizeOrderForLocal(
                { ...serverOrder, _pendingSync: 0 },
                existingTemp ? { ...existingTemp, id: Number(serverOrder.id) } : null
            );
            if (normalized) {
                normalized._pendingSync = 0;
                await localDb.orders.put(normalized);
            }
        }
    });
    notifyOfflineSyncChanged({ entity: 'order', replacedTempId: tId });
}

export async function clearOrderPendingFlag(id) {
    const numId = Number(id);
    if (!Number.isFinite(numId)) return;
    const existing = await localDb.orders.get(numId);
    if (existing && existing._pendingSync === 1) {
        await localDb.orders.update(numId, { _pendingSync: 0, updatedAt: new Date().toISOString() });
    }
}

export async function mirrorProducts(list) {
    if (!Array.isArray(list)) return;
    try {
        await localDb.products.bulkPut(
            list
                .filter((p) => p && Number.isFinite(Number(p.id)))
                .map((p) => ({ ...p, id: Number(p.id) }))
        );
    } catch (err) {
        console.warn('[LocalDB] No se pudieron espejar productos:', err?.message || err);
    }
}

export async function getLocalProducts(params = {}) {
    const all = await localDb.products.toArray();
    const activoFilter = parseBooleanFilter(params?.activo);
    const q = params?.q ? String(params.q).trim().toLowerCase() : '';
    const filtered = all.filter((p) => {
        if (activoFilter !== null && Boolean(p.activo) !== activoFilter) return false;
        if (q) {
            const hit =
                String(p.nombre || '').toLowerCase().includes(q) ||
                String(p.codigo || '').toLowerCase().includes(q) ||
                String(p.categoria || p.categoria_nombre || '').toLowerCase().includes(q);
            if (!hit) return false;
        }
        return true;
    });
    filtered.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    return filtered;
}

export async function mirrorCustomers(list) {
    if (!Array.isArray(list)) return;
    try {
        await localDb.customers.bulkPut(
            list
                .filter((c) => c && Number.isFinite(Number(c.id)))
                .map((c) => ({ ...c, id: Number(c.id) }))
        );
    } catch (err) {
        console.warn('[LocalDB] No se pudieron espejar clientes:', err?.message || err);
    }
}

export async function getLocalCustomers(params = {}) {
    const all = await localDb.customers.toArray();
    const activoFilter = parseBooleanFilter(params?.activo);
    const q = params?.q ? String(params.q).trim().toLowerCase() : '';
    const filtered = all.filter((c) => {
        if (activoFilter !== null && Boolean(c.activo ?? true) !== activoFilter) return false;
        if (q) {
            const hit =
                String(c.razon_social || '').toLowerCase().includes(q) ||
                String(c.cuit || '').toLowerCase().includes(q) ||
                String(c.email || '').toLowerCase().includes(q) ||
                String(c.localidad || '').toLowerCase().includes(q);
            if (!hit) return false;
        }
        return true;
    });
    filtered.sort((a, b) => String(a.razon_social || '').localeCompare(String(b.razon_social || ''), 'es'));
    return filtered;
}

export async function insertOptimisticCustomer(tempCustomer) {
    if (!tempCustomer || tempCustomer.id === undefined) return null;
    const doc = { ...tempCustomer, id: Number(tempCustomer.id), activo: true, _pendingSync: 1 };
    await localDb.customers.put(doc);
    notifyOfflineSyncChanged({ entity: 'customer', id: doc.id });
    return doc;
}

export async function setMeta(key, value) {
    try {
        await localDb.meta.put({ key, value, updatedAt: new Date().toISOString() });
    } catch (err) {
        console.warn(`[LocalDB] No se pudo guardar meta "${key}":`, err?.message || err);
    }
}

export async function getMeta(key) {
    try {
        const row = await localDb.meta.get(key);
        return row ? row.value : undefined;
    } catch {
        return undefined;
    }
}

export async function enqueueSyncMutation({
    method,
    url,
    payload = null,
    label = '',
    localTempId = null,
    entityType = null,
    entityId = null
}) {
    const item = {
        method: String(method || 'POST').toUpperCase(),
        url,
        payload,
        label,
        localTempId,
        entityType,
        entityId,
        createdAt: new Date().toISOString(),
        retries: 0,
        status: 'pending',
        lastError: null
    };
    const id = await localDb.syncQueue.add(item);
    notifyOfflineSyncChanged({ action: 'enqueued', queueId: id });
    return { ...item, id };
}

export async function getSyncQueueItems() {
    try {
        return await localDb.syncQueue.orderBy('id').toArray();
    } catch {
        return [];
    }
}

export async function getPendingSyncStats() {
    try {
        const items = await localDb.syncQueue.toArray();
        let pending = 0;
        let failed = 0;
        for (const it of items) {
            if (it.status === 'failed') failed++;
            else pending++;
        }
        return { pending, failed, total: pending + failed };
    } catch {
        return { pending: 0, failed: 0, total: 0 };
    }
}

export async function retryFailedSyncItems() {
    await localDb.syncQueue
        .where('status')
        .equals('failed')
        .modify({ status: 'pending', lastError: null });
    notifyOfflineSyncChanged({ action: 'retry_failed' });
}

export async function clearFailedSyncItems() {
    await localDb.syncQueue.where('status').equals('failed').delete();
    notifyOfflineSyncChanged({ action: 'clear_failed' });
}
