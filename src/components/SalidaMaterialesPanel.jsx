import { useState, useEffect, useMemo, useCallback } from 'react';
import client from '../api/client';
import GuiaRapidaBox from './GuiaRapidaBox';
import { getFechaHoyLocal, formatearFecha } from '../utils/fechas';
import { getFranjaInfo } from '../utils/geocoding';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

const ESTADO_LABELS = {
    pendiente: { label: 'Pendiente', bg: '#FEF3C7', color: '#92400E' },
    en_preparacion: { label: 'En Prep.', bg: '#DBEAFE', color: '#1E40AF' },
    esperando_pago: { label: 'Esp. Pago', bg: '#EDE9FE', color: '#5B21B6' },
    en_camino: { label: 'En Camino', bg: '#FFEDD5', color: '#C2410C' }
};

function getPickingStorageKey() {
    return `mixpoint_picking_checked_${getFechaHoyLocal()}`;
}

async function copiarTextoSeguro(texto) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // Fallback para HTTP / móvil
    }
    try {
        const textarea = document.createElement('textarea');
        textarea.value = texto;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return Boolean(ok);
    } catch {
        return false;
    }
}

export default function SalidaMaterialesPanel({
    remitos,
    tituloFiltro = '',
    onLimpiarFiltro,
    onAbrirHojaA4
}) {
    const [data, setData] = useState({
        materiales: [],
        totales: {
            total_pedidos: 0,
            total_bultos: 0,
            total_kilos: 0,
            total_productos: 0,
            fragiles: 0,
            pendientes_armar: 0,
            listos_o_camino: 0,
            total_importe: 0
        }
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [soloAlertaStock, setSoloAlertaStock] = useState(false);
    const [expandidos, setExpandidos] = useState({});
    const [copiadoMsg, setCopiadoMsg] = useState('');
    const [cargadosHoy, setCargadosHoy] = useState(() => {
        try {
            const raw = localStorage.getItem(getPickingStorageKey());
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    });

    const firmaFetch = useMemo(() => {
        if (!Array.isArray(remitos)) return 'ALL';
        return remitos.map((r) => `${r.id}:${r.estado}:${r.total}`).sort().join('|');
    }, [remitos]);

    const remitoIds = useMemo(() => {
        if (firmaFetch === 'ALL') return null;
        if (!firmaFetch) return [];
        return firmaFetch.split('|').map((part) => Number(part.split(':')[0])).filter(Boolean);
    }, [firmaFetch]);

    const cargarSalida = useCallback(async () => {
        if (Array.isArray(remitoIds) && remitoIds.length === 0) {
            setData({
                materiales: [],
                totales: {
                    total_pedidos: 0,
                    total_bultos: 0,
                    total_kilos: 0,
                    total_productos: 0,
                    fragiles: 0,
                    pendientes_armar: 0,
                    listos_o_camino: 0,
                    total_importe: 0
                }
            });
            setLoading(false);
            setError('');
            return;
        }

        setLoading(true);
        setError('');
        try {
            const payload = remitoIds ? { remito_ids: remitoIds } : {};
            const { data: res } = await client.post('/remitos/salida-materiales', payload);
            setData({
                materiales: Array.isArray(res.materiales) ? res.materiales : [],
                totales: res.totales || {}
            });
        } catch (err) {
            setError(err.response?.data?.error || 'No se pudo cargar la salida de materiales.');
        } finally {
            setLoading(false);
        }
    }, [remitoIds]);

    useEffect(() => {
        cargarSalida();
    }, [cargarSalida]);

    const toggleCargado = (prodId) => {
        setCargadosHoy((prev) => {
            const next = { ...prev, [prodId]: !prev[prodId] };
            try {
                localStorage.setItem(getPickingStorageKey(), JSON.stringify(next));
            } catch {
                // Ignorar error de almacenamiento
            }
            return next;
        });
    };

    const limpiarChecksDia = () => {
        setCargadosHoy({});
        try {
            localStorage.removeItem(getPickingStorageKey());
        } catch {
            // Ignorar
        }
    };

    const materialesFiltrados = useMemo(() => {
        return (data.materiales || []).filter((m) => {
            if (soloAlertaStock && !m.alerta_stock) return false;
            if (!busqueda.trim()) return true;
            const q = busqueda.toLowerCase();
            return (
                String(m.producto_nombre || '').toLowerCase().includes(q)
                || String(m.codigo || '').toLowerCase().includes(q)
                || String(m.categoria_nombre || '').toLowerCase().includes(q)
            );
        });
    }, [data.materiales, busqueda, soloAlertaStock]);

    const resumenProgreso = useMemo(() => {
        const list = data.materiales || [];
        const marcados = list.filter((m) => Boolean(cargadosHoy[m.producto_id])).length;
        const alertas = list.filter((m) => m.alerta_stock).length;
        return { marcados, total: list.length, alertas };
    }, [data.materiales, cargadosHoy]);

    const handleCopiarLista = async () => {
        if (materialesFiltrados.length === 0) return;
        const header = `📦 *SALIDA DE MATERIALES - MIX POINT*${tituloFiltro ? `\nFiltro: ${tituloFiltro}` : ''}\nPedidos: ${data.totales.total_pedidos || 0} | Total kg: ${data.totales.total_kilos || 0} kg\n`;
        const lines = materialesFiltrados.map((m) => {
            const check = cargadosHoy[m.producto_id] ? '✅' : '▫️';
            const stockWarn = m.alerta_stock ? ` ⚠️ (Stock: ${m.stock_actual})` : '';
            return `${check} *${m.producto_nombre}*: ${m.total_cantidad} ${m.unidad_medida} (${m.cantidad_pedidos} ped.)${stockWarn}`;
        });
        const texto = `${header}\n${lines.join('\n')}`;
        const ok = await copiarTextoSeguro(texto);
        setCopiadoMsg(ok ? '✅ Lista de materiales copiada para pegar en WhatsApp.' : 'No se pudo copiar automáticamente.');
        setTimeout(() => setCopiadoMsg(''), 3500);
    };

    const idsParaHojaA4 = useMemo(() => {
        if (Array.isArray(remitoIds) && remitoIds.length > 0) return remitoIds;
        const set = new Set();
        for (const m of data.materiales || []) {
            for (const det of m.remitos_detalle || []) {
                set.add(det.id);
            }
        }
        return Array.from(set);
    }, [remitoIds, data.materiales]);

    return (
        <div className="stack gap-md">
            <GuiaRapidaBox
                storageKey="salida_materiales"
                titulo="¿Cómo se usa Qué Cargar / Salida de Materiales?"
                resumen="Esta lista junta todos los productos de los pedidos seleccionados para que el depósito cargue rápido y sin errores."
                pasos={[
                    { titulo: '1. Revisá los totales', texto: 'Muestra cuántos kilos y unidades salen en total, separando lo que falta armar (⏳) de lo que ya está en camino (🚚).' },
                    { titulo: '2. Tildá lo que ya cargaste', texto: 'Tocá "Cargado" en cada fila para llevar el checklist del día. Se guarda solo en este dispositivo.' },
                    { titulo: '3. Controlá alertas y desglose', texto: 'Usá "⚠️ Solo alertas stock" si falta mercadería y "Ver X pedidos ▾" para saber a qué cliente va cada producto.' },
                    { titulo: '4. Compartí o imprimí', texto: 'Copiá la lista lista para pegar en WhatsApp del depósito o abrí la hoja A4 para imprimir.' }
                ]}
            />

            {/* BANNER DE FILTRO ACTIVO SI VIENE DE UN GRUPO O RUTA */}
            {tituloFiltro && (
                <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#FEF3C7',
                    border: '1.5px solid #F59E0B',
                    color: '#92400E',
                    fontSize: 13,
                    fontWeight: 700
                }}>
                    <span>📦 Mostrando salida consolidada de: <strong>{tituloFiltro}</strong></span>
                    {onLimpiarFiltro && (
                        <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={onLimpiarFiltro}
                            style={{ fontWeight: 700 }}
                        >
                            ✕ Ver todos los pedidos activos
                        </button>
                    )}
                </div>
            )}

            {/* KPIs CONSOLIDADOS */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #1A382B' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Kilos a Despachar</div>
                    <div className="mono" style={{ fontSize: 22, fontWeight: 900, color: '#1A382B', marginTop: 2 }}>
                        {data.totales.total_kilos || 0} kg
                    </div>
                    <div className="text-xs muted">{data.totales.total_productos || 0} materiales distintos</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #2563EB' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Pedidos & Bultos</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: '#1D4ED8', marginTop: 2 }}>
                        {data.totales.total_pedidos || 0} ped.
                    </div>
                    <div className="text-xs muted">{data.totales.total_bultos || 0} bultos · {fmtMoney(data.totales.total_importe)}</div>
                </div>
                <div className="card card-pad" style={{ padding: '12px 14px', borderLeft: '4px solid #F59E0B' }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Pendiente vs En Camino</div>
                    <div style={{ fontSize: 18, fontWeight: 900, color: '#B45309', marginTop: 4 }}>
                        ⏳ {data.totales.pendientes_armar || 0} armar · 🚚 {data.totales.listos_o_camino || 0} ruta
                    </div>
                    <div className="text-xs muted">
                        {data.totales.fragiles > 0 ? `⚠️ ${data.totales.fragiles} pedido(s) frágil(es)` : 'Sin cargas frágiles'}
                    </div>
                </div>
                <div className="card card-pad" style={{
                    padding: '12px 14px',
                    borderLeft: `4px solid ${resumenProgreso.alertas > 0 ? '#DC2626' : '#10B981'}`
                }}>
                    <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>Checklist Carga Hoy</div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: resumenProgreso.alertas > 0 ? '#B91C1C' : '#047857', marginTop: 2 }}>
                        {resumenProgreso.marcados} / {resumenProgreso.total}
                    </div>
                    <div className="text-xs muted">
                        {resumenProgreso.alertas > 0 ? `🚨 ${resumenProgreso.alertas} con stock justo/faltante` : 'Stock cubierto para salida'}
                    </div>
                </div>
            </div>

            {/* BARRA DE HERRAMIENTAS */}
            <div className="card card-pad" style={{ background: 'var(--color-surface)' }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                    <input
                        type="text"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="🔍 Filtrar material, código o categoría..."
                        style={{
                            flex: 1,
                            minWidth: 210,
                            padding: '9px 12px',
                            borderRadius: 8,
                            border: '1.5px solid var(--color-border-strong)',
                            fontSize: 13.5,
                            background: '#FFFFFF'
                        }}
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                            type="button"
                            className={`btn btn-sm ${soloAlertaStock ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setSoloAlertaStock((v) => !v)}
                            style={{
                                fontWeight: 700,
                                ...(soloAlertaStock ? { background: '#DC2626', borderColor: '#DC2626' } : {})
                            }}
                        >
                            ⚠️ Solo alertas stock ({resumenProgreso.alertas})
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={handleCopiarLista}
                            disabled={materialesFiltrados.length === 0}
                            style={{ fontWeight: 700 }}
                        >
                            📋 Copiar para Depósito
                        </button>
                        {onAbrirHojaA4 && idsParaHojaA4.length > 0 && (
                            <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => onAbrirHojaA4(idsParaHojaA4)}
                                style={{ fontWeight: 700 }}
                            >
                                🖨️ Imprimir A4 ({idsParaHojaA4.length})
                            </button>
                        )}
                        {resumenProgreso.marcados > 0 && (
                            <button
                                type="button"
                                className="btn btn-xs btn-ghost"
                                onClick={limpiarChecksDia}
                                title="Desmarcar todos los checks del día"
                            >
                                Reiniciar checks
                            </button>
                        )}
                    </div>
                </div>
                {copiadoMsg && (
                    <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: '#047857' }}>
                        {copiadoMsg}
                    </div>
                )}
            </div>

            {error && <div className="alert-banner error">{error}</div>}

            {/* LISTADO CONSOLIDADO DE MATERIALES */}
            {loading ? (
                <div className="card card-pad muted" style={{ textAlign: 'center', padding: 36 }}>
                    Calculando salida consolidada de materiales...
                </div>
            ) : materialesFiltrados.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: '40px 20px' }}>
                    <div style={{ fontSize: 38, marginBottom: 8 }}>📦</div>
                    <p style={{ fontWeight: 700, marginBottom: 4 }}>No hay materiales para mostrar</p>
                    <p className="muted text-sm" style={{ margin: 0 }}>
                        {soloAlertaStock
                            ? 'No hay productos con faltante de stock en esta selección.'
                            : 'No hay remitos activos en el filtro seleccionado.'}
                    </p>
                </div>
            ) : (
                <div className="stack gap-sm">
                    {materialesFiltrados.map((m) => {
                        const checked = Boolean(cargadosHoy[m.producto_id]);
                        const abierto = Boolean(expandidos[m.producto_id]);
                        const pctPend = m.total_cantidad > 0 ? Math.round((m.cantidad_pendiente / m.total_cantidad) * 100) : 0;
                        const pctCam = 100 - pctPend;

                        return (
                            <div
                                key={m.producto_id}
                                className="card"
                                style={{
                                    padding: '14px 16px',
                                    borderRadius: 12,
                                    background: checked ? '#F0FDF4' : '#FFFFFF',
                                    border: `1.5px solid ${m.alerta_stock ? '#FCA5A5' : (checked ? '#86EFAC' : 'var(--color-border)')}`,
                                    borderLeft: `6px solid ${m.alerta_stock ? '#DC2626' : (checked ? '#16A34A' : '#1A382B')}`
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                                    {/* IZQUIERDA: CHECKBOX + NOMBRE */}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 230 }}>
                                        <label
                                            style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: 6,
                                                cursor: 'pointer',
                                                padding: '6px 10px',
                                                borderRadius: 8,
                                                background: checked ? '#DCFCE7' : '#F8FAFC',
                                                border: `1px solid ${checked ? '#4ADE80' : '#CBD5E1'}`,
                                                fontSize: 12,
                                                fontWeight: 800,
                                                color: checked ? '#166534' : '#475569'
                                            }}
                                            title="Marcar material como cargado"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => toggleCargado(m.producto_id)}
                                                style={{ width: 17, height: 17, cursor: 'pointer' }}
                                            />
                                            <span>{checked ? 'Cargado' : 'Cargar'}</span>
                                        </label>

                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                <span style={{
                                                    fontSize: 15.5,
                                                    fontWeight: 800,
                                                    textDecoration: checked ? 'line-through' : 'none',
                                                    color: checked ? '#166534' : 'var(--color-text)'
                                                }}>
                                                    {m.producto_nombre}
                                                </span>
                                                {m.codigo && (
                                                    <span className="mono text-xs muted">{m.codigo}</span>
                                                )}
                                                <span style={{
                                                    fontSize: 10.5,
                                                    fontWeight: 700,
                                                    padding: '2px 7px',
                                                    borderRadius: 999,
                                                    background: '#F1F5F9',
                                                    color: '#475569'
                                                }}>
                                                    {m.categoria_nombre}
                                                </span>
                                            </div>

                                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 4, fontSize: 12 }}>
                                                <span style={{ color: '#92400E', fontWeight: 700 }}>
                                                    ⏳ Armar: {m.cantidad_pendiente} {m.unidad_medida}
                                                </span>
                                                <span style={{ color: '#C2410C', fontWeight: 700 }}>
                                                    🚚 En camino: {m.cantidad_en_camino} {m.unidad_medida}
                                                </span>
                                                <span style={{
                                                    fontWeight: 800,
                                                    color: m.alerta_stock ? '#B91C1C' : '#047857'
                                                }}>
                                                    {m.alerta_stock ? '🚨 Stock insuficiente:' : '📦 Stock actual:'} {m.stock_actual} {m.unidad_medida}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* DERECHA: TOTAL Y BOTÓN DESPLEGAR */}
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                        <div style={{ textAlign: 'right' }}>
                                            <div className="text-xs muted" style={{ fontWeight: 700 }}>TOTAL SALIDA</div>
                                            <div className="mono" style={{ fontSize: 20, fontWeight: 900, color: '#1A382B' }}>
                                                {m.total_cantidad} <span style={{ fontSize: 13 }}>{m.unidad_medida}</span>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-xs"
                                            onClick={() => setExpandidos((prev) => ({ ...prev, [m.producto_id]: !prev[m.producto_id] }))}
                                            style={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                                        >
                                            {abierto ? `Ocultar (${m.cantidad_pedidos}) ▴` : `Ver ${m.cantidad_pedidos} pedido${m.cantidad_pedidos === 1 ? '' : 's'} ▾`}
                                        </button>
                                    </div>
                                </div>

                                {/* BARRA VISUAL PENDIENTE VS EN CAMINO */}
                                {m.total_cantidad > 0 && (
                                    <div style={{
                                        marginTop: 10,
                                        height: 6,
                                        borderRadius: 999,
                                        background: '#E2E8F0',
                                        overflow: 'hidden',
                                        display: 'flex'
                                    }} title={`Pendiente de armar: ${pctPend}% · En camino: ${pctCam}%`}>
                                        {pctPend > 0 && (
                                            <div style={{ width: `${pctPend}%`, background: '#F59E0B' }} />
                                        )}
                                        {pctCam > 0 && (
                                            <div style={{ width: `${pctCam}%`, background: '#10B981' }} />
                                        )}
                                    </div>
                                )}

                                {/* DETALLE EXPANDIBLE POR REMITO */}
                                {abierto && (
                                    <div className="table-wrap" style={{ marginTop: 12, borderTop: '1px solid var(--color-border)', paddingTop: 10 }}>
                                        <table className="data-table" style={{ fontSize: 12 }}>
                                            <thead>
                                                <tr>
                                                    <th>Remito</th>
                                                    <th>Cliente</th>
                                                    <th>Zona</th>
                                                    <th>Día / Horario</th>
                                                    <th>Estado</th>
                                                    <th className="text-right">Cantidad</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {m.remitos_detalle.map((det) => {
                                                    const st = ESTADO_LABELS[det.estado] || { label: det.estado, bg: '#F1F5F9', color: '#334155' };
                                                    const franjaInfo = det.franja_horaria ? getFranjaInfo(det.franja_horaria) : null;
                                                    return (
                                                        <tr key={`${m.producto_id}-${det.id}`}>
                                                            <td className="mono" style={{ fontWeight: 700 }}>{det.numero}</td>
                                                            <td>{det.cliente_nombre}</td>
                                                            <td>{det.zona_entrega || det.cliente_localidad || '—'}</td>
                                                            <td>
                                                                {det.fecha_entrega_programada ? formatearFecha(det.fecha_entrega_programada) : 'Sin día'}
                                                                {franjaInfo && ` · ${franjaInfo.corto}`}
                                                                {det.horario_entrega ? ` (${det.horario_entrega})` : ''}
                                                            </td>
                                                            <td>
                                                                <span style={{
                                                                    fontSize: 10.5,
                                                                    fontWeight: 700,
                                                                    padding: '2px 7px',
                                                                    borderRadius: 6,
                                                                    background: st.bg,
                                                                    color: st.color
                                                                }}>
                                                                    {st.label}
                                                                </span>
                                                            </td>
                                                            <td className="text-right mono" style={{ fontWeight: 800 }}>
                                                                {det.cantidad} {m.unidad_medida}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
