/**
 * Cola persistente en localStorage para confirmaciones de entrega realizadas sin señal.
 * Permite sincronizar automáticamente comprobantes, cambio de estado y cobros al recuperar conexión.
 */

const STORAGE_KEY = 'mixpoint_offline_entregas_v1';
const EVENT_NAME = 'mixpoint-offline-queue-changed';

function readQueue() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeQueue(items) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { count: items.length } }));
    } catch (err) {
        console.error('[OfflineQueue] No se pudo guardar en localStorage:', err);
    }
}

export function getPendingEntregas() {
    return readQueue();
}

export function enqueueEntrega(entrega) {
    const actuales = readQueue();
    const nueva = {
        ...entrega,
        localId: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString()
    };
    const filtrados = actuales.filter((it) => Number(it.remitoId) !== Number(entrega.remitoId));
    filtrados.push(nueva);
    writeQueue(filtrados);
    return nueva;
}

export function removePendingEntrega(localId) {
    const actuales = readQueue();
    const filtrados = actuales.filter((it) => it.localId !== localId);
    writeQueue(filtrados);
}

export async function syncPendingEntregas(client) {
    const pendientes = readQueue();
    if (pendientes.length === 0) return { sincronizadas: 0, fallidas: 0 };

    let sincronizadas = 0;
    let fallidas = 0;

    for (const item of pendientes) {
        try {
            if (item.recibidoPor || item.notasEntrega || item.fotoPreview) {
                await client.post(`/remitos/${item.remitoId}/comprobante-entrega`, {
                    recibido_por: item.recibidoPor || '',
                    notas_entrega: item.notasEntrega || '',
                    foto_entrega_base64: item.fotoPreview || null
                });
            }

            if (item.estadoActual !== 'entregado') {
                await client.put(`/remitos/${item.remitoId}/estado`, { estado: 'entregado' });
            }

            if (item.registrarCobro && Number(item.montoCobro) > 0) {
                const montoNum = Number(item.montoCobro);
                await client.post('/cuenta-corriente', {
                    entidad_tipo: 'cliente',
                    entidad_id: item.clienteId,
                    tipo: 'cobro',
                    monto: montoNum,
                    medio_pago: item.medioPagoCobro || 'efectivo',
                    observaciones: `Cobro en entrega remito ${item.numero} (Offline Sync)`
                });
                await client.put(`/remitos/${item.remitoId}/estado-pago`, {
                    estado_pago: montoNum >= Number(item.totalRemito || 0) ? 'pagado' : 'parcial',
                    metodo_pago: item.medioPagoCobro || 'efectivo'
                });
            }

            removePendingEntrega(item.localId);
            sincronizadas++;
        } catch (err) {
            if (err.response && err.response.status >= 400 && err.response.status < 500) {
                // Error lógico permanente (ej. remito anulado): evitar bloqueo eterno de la cola
                removePendingEntrega(item.localId);
            }
            fallidas++;
        }
    }

    return { sincronizadas, fallidas };
}

export const OFFLINE_QUEUE_EVENT = EVENT_NAME;
