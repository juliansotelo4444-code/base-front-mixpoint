import { useState, useEffect, useMemo } from 'react';
import Modal from './Modal';
import client from '../api/client';
import { formatearFecha } from '../utils/fechas';
import {
    getFranjaInfo,
    esPedidoFragil,
    buildGoogleMapsSingleStopUrl,
    buildGoogleMapsTramosEnOrden,
    DEPOSITO_MIXPOINT
} from '../utils/geocoding';
import { getLocalOrderById } from '../db/localDb';

const DRIVER_PHONES_KEY = 'mixpoint_driver_phones';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
}).format(Number(n) || 0);

function leerTelefonosGuardados() {
    try {
        const raw = localStorage.getItem(DRIVER_PHONES_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function normalizarTelArgentina(raw) {
    let tel = String(raw || '').replace(/\D/g, '');
    if (tel.startsWith('0')) tel = tel.slice(1);
    if (tel.startsWith('15')) tel = '11' + tel.slice(2);
    if (!tel.startsWith('54') && tel.length >= 10) tel = '549' + tel;
    return tel;
}

function buildWhatsAppUrl(telefono, texto) {
    const norm = normalizarTelArgentina(telefono);
    const encoded = encodeURIComponent(texto);
    return norm.length >= 10
        ? `https://wa.me/${norm}?text=${encoded}`
        : `https://wa.me/?text=${encoded}`;
}

async function copiarTextoSeguro(texto) {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch {
        // fallback HTTP / móvil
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

function getEstadoPagoTexto(r) {
    const pagado = Boolean(r.pago_validado) || r.estado_pago === 'pagado';
    if (pagado) return { texto: '✅ PAGADO', corto: 'Pagado', bg: '#ECFDF5', color: '#047857' };
    if (r.estado_pago === 'cuenta_corriente') return { texto: `📑 A cuenta corriente (${fmtMoney(r.total)})`, corto: 'Cta. Cte.', bg: '#F1F5F9', color: '#334155' };
    if (r.estado_pago === 'bonificado') return { texto: '🎁 Bonificado', corto: 'Bonificado', bg: '#F0FDFA', color: '#0F766E' };
    if (r.estado_pago === 'parcial') return { texto: `🌓 Parcial (total ${fmtMoney(r.total)})`, corto: 'Parcial', bg: '#EFF6FF', color: '#1D4ED8' };
    return { texto: `⏳ PENDIENTE (${fmtMoney(r.total)})`, corto: `Pendiente (${fmtMoney(r.total)})`, bg: '#FFFBEB', color: '#B45309' };
}

function formatearBloquePedido(r, idx, opts) {
    const lines = [];
    const header = idx !== null
        ? `*${idx + 1}) ${r.cliente_nombre || 'Cliente'} (${r.numero || `#${r.id}`})*`
        : `*${r.cliente_nombre || 'Cliente'} (${r.numero || `#${r.id}`})*`;
    lines.push(header);

    if (opts.incluirContacto) {
        const dir = r.direccion_entrega || r.cliente_direccion || r.cliente_direccion_base || 'Sin dirección';
        const loc = r.cliente_localidad || '';
        lines.push(`📍 ${dir}${loc && !dir.toLowerCase().includes(loc.toLowerCase()) ? ` (${loc})` : ''}`);
        if (r.cliente_telefono) {
            lines.push(`📞 Tel cliente: ${r.cliente_telefono}`);
        }
    }

    if (opts.incluirLogistica) {
        const meta = [`📦 ${Math.max(1, Number(r.bultos) || 1)} bulto(s)`];
        if (Number(r.peso_kg) > 0) meta.push(`${Number(r.peso_kg)} kg`);
        if (r.fecha_entrega_programada) {
            meta.push(`📅 ${formatearFecha(r.fecha_entrega_programada)}`);
        }
        const franjaTexto = r.horario_entrega
            ? `⏰ ${r.horario_entrega}`
            : r.franja_horaria
                ? `⏰ ${getFranjaInfo(r.franja_horaria).corto}`
                : '';
        if (franjaTexto) meta.push(franjaTexto);
        lines.push(meta.join(' · '));
        if (esPedidoFragil(r)) {
            lines.push('⚠️ *CARGA FRÁGIL*');
        }
        if (r.observaciones && String(r.observaciones).trim()) {
            lines.push(`📝 Nota: ${String(r.observaciones).trim()}`);
        }
    }

    if (opts.incluirPago) {
        lines.push(`Pago: *${getEstadoPagoTexto(r).texto}*`);
    }

    if (opts.incluirProductos) {
        const items = Array.isArray(r.items) ? r.items : [];
        if (items.length > 0) {
            lines.push('🛒 *Qué lleva:*');
            for (const it of items) {
                const cant = Number(it.cantidad) || 0;
                const u = it.unidad_medida || 'kg';
                const nom = it.producto_nombre || it.nombre || `Producto #${it.producto_id}`;
                lines.push(`  • ${cant} ${u} — ${nom}`);
            }
        } else {
            lines.push('🛒 Qué lleva: (sin detalle cargado)');
        }
    }

    if (opts.incluirMaps) {
        const stopUrl = buildGoogleMapsSingleStopUrl(r);
        if (stopUrl) {
            lines.push(`🗺️ Cómo llegar: ${stopUrl}`);
        }
    }

    return lines.join('\n');
}

export default function EnviarConductorModal({
    isOpen,
    onClose,
    remitos = [],
    titulo = '',
    usuariosEquipo = [],
    defaultDriverId = '',
    tramosMaps = null
}) {
    const [loading, setLoading] = useState(false);
    const [detalles, setDetalles] = useState([]);
    const [driverId, setDriverId] = useState('');
    const [telefono, setTelefono] = useState('');
    const [modoEnvio, setModoEnvio] = useState('juntos'); // 'juntos' | 'uno_a_uno'
    const [enviadosIds, setEnviadosIds] = useState(() => new Set());
    const [enviadosMapas, setEnviadosMapas] = useState(() => new Set());
    const [mostrarAvanzado, setMostrarAvanzado] = useState(false);
    const [incluirProductos, setIncluirProductos] = useState(true);
    const [incluirMaps, setIncluirMaps] = useState(true);
    const [incluirContacto, setIncluirContacto] = useState(true);
    const [incluirPago, setIncluirPago] = useState(true);
    const [incluirLogistica, setIncluirLogistica] = useState(true);
    const [textoEditado, setTextoEditado] = useState(null);
    const [feedback, setFeedback] = useState('');
    const [errorCarga, setErrorCarga] = useState('');

    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelado = false;
        setTextoEditado(null);
        setFeedback('');
        setErrorCarga('');
        setModoEnvio('juntos');
        setEnviadosIds(new Set());
        setEnviadosMapas(new Set());
        setMostrarAvanzado(false);

        const ids = (remitos || []).map((r) => Number(r?.id)).filter((n) => Number.isFinite(n) && n > 0);
        if (ids.length === 0) {
            setDetalles([]);
            return undefined;
        }

        let initialDriver = defaultDriverId ? String(defaultDriverId) : '';
        if (!initialDriver) {
            const firstWithDriver = (remitos || []).find((r) => r?.repartidor_asignado_id);
            if (firstWithDriver) initialDriver = String(firstWithDriver.repartidor_asignado_id);
        }
        setDriverId(initialDriver);
        const phones = leerTelefonosGuardados();
        setTelefono(initialDriver ? (phones[initialDriver] || '') : '');

        async function cargarDetalles() {
            setLoading(true);
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                const locales = await Promise.all(ids.map((id) => getLocalOrderById(id)));
                const mapLocal = new Map(locales.filter(Boolean).map((o) => [Number(o.id), o]));
                if (!cancelado) {
                    setDetalles((remitos || []).map((r) => ({ ...r, ...(mapLocal.get(Number(r.id)) || {}) })));
                    setLoading(false);
                }
                return;
            }

            try {
                const { data } = await client.post('/remitos/hoja-de-ruta', { remito_ids: ids });
                if (cancelado) return;
                const mapDet = new Map((data?.remitos || []).map((o) => [Number(o.id), o]));
                setDetalles((remitos || []).map((r) => ({ ...r, ...(mapDet.get(Number(r.id)) || {}) })));
            } catch {
                const locales = await Promise.all(ids.map((id) => getLocalOrderById(id)));
                const mapLocal = new Map(locales.filter(Boolean).map((o) => [Number(o.id), o]));
                if (!cancelado) {
                    setDetalles((remitos || []).map((r) => ({ ...r, ...(mapLocal.get(Number(r.id)) || {}) })));
                    setErrorCarga('Mostrando datos guardados en el dispositivo.');
                }
            } finally {
                if (!cancelado) setLoading(false);
            }
        }

        cargarDetalles();
        return () => { cancelado = true; };
    }, [isOpen, remitos, defaultDriverId]);

    const handleChangeDriver = (nextId) => {
        setDriverId(nextId);
        const phones = leerTelefonosGuardados();
        setTelefono(nextId ? (phones[nextId] || '') : '');
    };

    const handleChangeTelefono = (val) => {
        setTelefono(val);
        if (driverId) {
            try {
                const phones = leerTelefonosGuardados();
                phones[driverId] = val;
                localStorage.setItem(DRIVER_PHONES_KEY, JSON.stringify(phones));
            } catch {
                // ignorar cuota
            }
        }
    };

    const marcarEnviado = (id) => {
        setEnviadosIds((prev) => {
            const next = new Set(prev);
            next.add(Number(id));
            return next;
        });
    };

    const marcarMapaEnviado = (tramoNum) => {
        setEnviadosMapas((prev) => {
            const next = new Set(prev);
            next.add(Number(tramoNum));
            return next;
        });
    };

    const driverNombre = useMemo(() => {
        if (!driverId) return '';
        return usuariosEquipo.find((u) => String(u.id) === String(driverId))?.nombre || '';
    }, [driverId, usuariosEquipo]);

    const tramosCalculados = useMemo(() => {
        if (Array.isArray(tramosMaps) && tramosMaps.length > 0) return tramosMaps;
        if (detalles.length <= 1) return [];
        return buildGoogleMapsTramosEnOrden(detalles, DEPOSITO_MIXPOINT, 10);
    }, [tramosMaps, detalles]);

    const opts = useMemo(() => ({
        incluirProductos,
        incluirMaps,
        incluirContacto,
        incluirPago,
        incluirLogistica
    }), [incluirProductos, incluirMaps, incluirContacto, incluirPago, incluirLogistica]);

    const resumenViaje = useMemo(() => {
        const totalBultos = detalles.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const totalItems = detalles.reduce((acc, r) => acc + (Array.isArray(r.items) ? r.items.length : 0), 0);
        return { totalBultos, totalItems };
    }, [detalles]);

    const mensajeGenerado = useMemo(() => {
        if (detalles.length === 0) return '';
        const saludo = driverNombre ? `Hola *${driverNombre}*!` : 'Hola!';
        if (detalles.length === 1) {
            return `${saludo} Te paso el pedido para entregar:\n\n${formatearBloquePedido(detalles[0], null, opts)}`;
        }

        const headerLines = [
            `${saludo} Te paso el viaje${titulo ? ` — *${titulo}*` : ''}`,
            `*${detalles.length} parada(s)* · *${resumenViaje.totalBultos} bulto(s)*`
        ];

        if (opts.incluirMaps && tramosCalculados.length > 0) {
            headerLines.push('');
            headerLines.push('🗺️ *Mapa del recorrido:*');
            for (const tr of tramosCalculados) {
                if (tr.url) {
                    const label = tramosCalculados.length > 1
                        ? `Mapa ${tr.tramo} (paradas ${tr.desde} a ${tr.hasta})`
                        : `Abrir ruta (${tr.cantidad} paradas)`;
                    headerLines.push(`• ${label}: ${tr.url}`);
                }
            }
        }

        const blocks = detalles.map((r, idx) => formatearBloquePedido(r, idx, opts));
        return `${headerLines.join('\n')}\n\n${blocks.join('\n\n──────────\n\n')}`;
    }, [detalles, driverNombre, titulo, opts, tramosCalculados, resumenViaje.totalBultos]);

    const textoFinal = textoEditado !== null ? textoEditado : mensajeGenerado;
    const mensajeEsLargo = textoFinal.length > 3200;
    const esVariosMapas = tramosCalculados.length > 1;

    const buildMensajeMapa = (tr) => {
        const saludo = driverNombre ? `Hola *${driverNombre}*!` : 'Hola!';
        const paradasTramo = Array.isArray(tr.paradas) && tr.paradas.length > 0
            ? tr.paradas.map((p) => detalles.find((d) => Number(d.id) === Number(p.id)) || p)
            : detalles.slice(tr.desde - 1, tr.hasta);

        const lines = [
            `${saludo} *Mapa ${tr.tramo} (paradas ${tr.desde} a ${tr.hasta})*${titulo ? ` · ${titulo}` : ''}`
        ];
        if (opts.incluirMaps && tr.url) {
            lines.push(`🗺️ Abrir en Google Maps: ${tr.url}`);
        }
        const blocks = paradasTramo.map((r, i) => formatearBloquePedido(r, (tr.desde - 1) + i, opts));
        return `${lines.join('\n')}\n\n${blocks.join('\n\n──────────\n\n')}`;
    };

    const handleCopiar = async (txt) => {
        const ok = await copiarTextoSeguro(txt);
        setFeedback(ok ? '✅ Texto copiado.' : '⚠️ No se pudo copiar.');
        setTimeout(() => setFeedback(''), 3000);
    };

    if (!isOpen) return null;

    const esUnSoloPedido = detalles.length === 1;

    return (
        <Modal
            title={esUnSoloPedido ? `📲 Mandar pedido al chofer` : `📲 Mandar ${detalles.length} pedido(s) al chofer`}
            onClose={onClose}
            width={640}
        >
            <div className="stack gap-md">
                {errorCarga && (
                    <div className="alert-banner" style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}>
                        {errorCarga}
                    </div>
                )}
                {feedback && (
                    <div className="alert-banner" style={{ background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', fontWeight: 700 }}>
                        {feedback}
                    </div>
                )}

                {/* 1. CHOFER Y TELÉFONO */}
                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
                    <div className="field">
                        <label>¿A qué chofer se lo mandás?</label>
                        <select value={driverId} onChange={(e) => handleChangeDriver(e.target.value)}>
                            <option value="">Elegir chofer…</option>
                            {usuariosEquipo.map((u) => (
                                <option key={u.id} value={u.id}>{u.nombre}</option>
                            ))}
                        </select>
                    </div>
                    <div className="field">
                        <label>📱 WhatsApp del chofer</label>
                        <input
                            type="tel"
                            value={telefono}
                            onChange={(e) => handleChangeTelefono(e.target.value)}
                            placeholder="Ej: 11 5555-6666 (se guarda solo)"
                        />
                        <span className="text-xs muted" style={{ marginTop: 2, display: 'block' }}>
                            Se guarda en este equipo para no volver a escribirlo la próxima vez.
                        </span>
                    </div>
                </div>

                {/* 2. MODO: TODO JUNTO VS UNO POR UNO (SOLO SI HAY MÁS DE 1 PEDIDO) */}
                {!esUnSoloPedido && (
                    <div className="stack gap-xs">
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, background: 'var(--color-surface-sunken)', padding: 4, borderRadius: 10, border: '1px solid var(--color-border)' }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${modoEnvio === 'juntos' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setModoEnvio('juntos')}
                                style={{ justifyContent: 'center', fontWeight: 800 }}
                            >
                                📲 Mandar todo junto
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${modoEnvio === 'uno_a_uno' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setModoEnvio('uno_a_uno')}
                                style={{ justifyContent: 'center', fontWeight: 800 }}
                            >
                                📩 Mandar uno por uno ({detalles.length})
                            </button>
                        </div>
                        <div className="text-xs muted">
                            {modoEnvio === 'juntos'
                                ? 'Ideal para viajes cortos: arma 1 solo mensaje (o 1 por mapa si son más de 10 paradas) con el link de Google Maps y todos los detalles.'
                                : 'Ideal para no confundirse: mandás cada pedido en un mensaje separado y te marca "✅ Enviado" para saber cuáles ya mandaste.'}
                        </div>
                    </div>
                )}

                {loading ? (
                    <div className="muted text-sm" style={{ padding: '24px 0', textAlign: 'center' }}>
                        Cargando los productos de cada pedido…
                    </div>
                ) : (esUnSoloPedido || modoEnvio === 'juntos') ? (
                    <div className="stack gap-sm">
                        {/* TARJETA RESUMEN CLARA */}
                        <div style={{
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: 'var(--color-surface-sunken)',
                            border: '1px solid var(--color-border)',
                            fontSize: 13.5,
                            lineHeight: 1.5
                        }}>
                            {esUnSoloPedido ? (
                                <>
                                    <div style={{ fontWeight: 800, fontSize: 15 }}>
                                        📍 {detalles[0].direccion_entrega || detalles[0].cliente_direccion || 'Sin dirección'}
                                    </div>
                                    <div className="muted text-xs" style={{ marginTop: 3 }}>
                                        <strong>{detalles[0].cliente_nombre}</strong> · {detalles[0].numero} · 📦 {Math.max(1, Number(detalles[0].bultos) || 1)} bulto(s) · {resumenViaje.totalItems} producto(s)
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div style={{ fontWeight: 800 }}>
                                        Listo para enviar: {detalles.length} pedido(s) · {resumenViaje.totalBultos} bulto(s) · {resumenViaje.totalItems} producto(s)
                                    </div>
                                    <div className="muted text-xs" style={{ marginTop: 2 }}>
                                        Incluye dirección, teléfono del cliente, qué lleva cada pedido, si está pago y links de Google Maps.
                                    </div>
                                </>
                            )}
                        </div>

                        {/* BOTÓN(ES) PRINCIPALES */}
                        {!esUnSoloPedido && (esVariosMapas || mensajeEsLargo) ? (
                            <div className="stack gap-xs">
                                <div className="text-xs muted" style={{ fontWeight: 700 }}>
                                    Como son varios pedidos, mandalo por partes para que WhatsApp no corte el mensaje:
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                                    {tramosCalculados.map((tr) => {
                                        const mapaEnviado = enviadosMapas.has(Number(tr.tramo));
                                        return (
                                            <a
                                                key={tr.tramo}
                                                href={buildWhatsAppUrl(telefono, buildMensajeMapa(tr))}
                                                target="_blank"
                                                rel="noreferrer"
                                                onClick={() => marcarMapaEnviado(tr.tramo)}
                                                className="btn"
                                                style={{
                                                    background: mapaEnviado ? '#059669' : '#16A34A',
                                                    color: '#FFFFFF',
                                                    border: mapaEnviado ? '2px solid #065F46' : 'none',
                                                    fontWeight: 800,
                                                    justifyContent: 'center',
                                                    textDecoration: 'none'
                                                }}
                                            >
                                                {mapaEnviado
                                                    ? `✅ Mapa ${tr.tramo} enviado (paradas ${tr.desde}–${tr.hasta})`
                                                    : `📲 Mandar Mapa ${tr.tramo} (paradas ${tr.desde}–${tr.hasta})`}
                                            </a>
                                        );
                                    })}
                                </div>
                                <div className="text-xs muted">
                                    Al abrir WhatsApp cada botón cambia a <strong>✅ enviado</strong> para no repetir mapas ni olvidarte de ninguno.
                                </div>
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => handleCopiar(textoFinal)}
                                        style={{ fontWeight: 700 }}
                                    >
                                        📋 Copiar todo junto
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <a
                                    href={buildWhatsAppUrl(telefono, textoFinal)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn"
                                    style={{
                                        flex: 1,
                                        minWidth: 220,
                                        background: '#16A34A',
                                        color: '#FFFFFF',
                                        border: 'none',
                                        fontWeight: 800,
                                        fontSize: 15,
                                        padding: '12px 18px',
                                        justifyContent: 'center',
                                        textDecoration: 'none'
                                    }}
                                >
                                    📲 Abrir WhatsApp y Enviar
                                </a>
                                <button
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => handleCopiar(textoFinal)}
                                    style={{ fontWeight: 700, padding: '12px 16px' }}
                                >
                                    📋 Copiar texto
                                </button>
                            </div>
                        )}
                    </div>
                ) : (
                    /* MODO UNO POR UNO CON TILDES DE ENVIADO */
                    <div className="stack gap-xs" style={{ maxHeight: 330, overflowY: 'auto', paddingRight: 2 }}>
                        {detalles.map((r, idx) => {
                            const dir = r.direccion_entrega || r.cliente_direccion || 'Sin dirección';
                            const items = Array.isArray(r.items) ? r.items : [];
                            const prodPreview = items.length > 0
                                ? items.slice(0, 3).map((it) => `${it.cantidad} ${it.unidad_medida || 'kg'} ${it.producto_nombre || ''}`).join(', ') + (items.length > 3 ? ` (+${items.length - 3} más)` : '')
                                : 'Sin detalle de productos';
                            const pagoInfo = getEstadoPagoTexto(r);
                            const yaEnviado = enviadosIds.has(Number(r.id));
                            const msgOne = `${driverNombre ? `Hola *${driverNombre}*! ` : ''}Pedido #${idx + 1}:\n\n${formatearBloquePedido(r, null, opts)}`;

                            return (
                                <div
                                    key={r.id}
                                    style={{
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        border: `1px solid ${yaEnviado ? '#86EFAC' : 'var(--color-border)'}`,
                                        background: yaEnviado ? '#F0FDF4' : 'var(--color-surface)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        gap: 10,
                                        flexWrap: 'wrap'
                                    }}
                                >
                                    <div style={{ flex: 1, minWidth: 210 }}>
                                        <div style={{ fontWeight: 800, fontSize: 13.5, lineHeight: 1.3 }}>
                                            📍 {dir}
                                        </div>
                                        <div className="text-xs muted" style={{ marginTop: 2 }}>
                                            <strong>#{idx + 1} · {r.cliente_nombre}</strong> · {r.numero} ·{' '}
                                            <span style={{ color: pagoInfo.color, fontWeight: 700 }}>{pagoInfo.corto}</span>
                                        </div>
                                        <div className="text-xs muted" style={{ marginTop: 2 }}>
                                            🛒 {prodPreview}
                                        </div>
                                    </div>
                                    <a
                                        href={buildWhatsAppUrl(telefono, msgOne)}
                                        target="_blank"
                                        rel="noreferrer"
                                        onClick={() => marcarEnviado(r.id)}
                                        className="btn btn-sm"
                                        style={{
                                            background: yaEnviado ? '#059669' : '#16A34A',
                                            color: '#FFFFFF',
                                            border: 'none',
                                            textDecoration: 'none',
                                            fontWeight: 700,
                                            flexShrink: 0
                                        }}
                                    >
                                        {yaEnviado ? '✅ Enviado' : '📲 Enviar'}
                                    </a>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* OPCIONES AVANZADAS COLAPSABLES */}
                <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 10 }}>
                    <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setMostrarAvanzado((prev) => !prev)}
                            style={{ fontWeight: 700, fontSize: 12.5 }}
                        >
                            ⚙️ {mostrarAvanzado ? 'Ocultar vista previa y opciones' : 'Personalizar o editar el texto'}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                            Cerrar
                        </button>
                    </div>

                    {mostrarAvanzado && (
                        <div className="stack gap-sm" style={{ marginTop: 10 }}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                                {[
                                    { key: 'prod', checked: incluirProductos, set: setIncluirProductos, label: 'Productos' },
                                    { key: 'maps', checked: incluirMaps, set: setIncluirMaps, label: 'Google Maps' },
                                    { key: 'cont', checked: incluirContacto, set: setIncluirContacto, label: 'Dirección y tel.' },
                                    { key: 'pago', checked: incluirPago, set: setIncluirPago, label: 'Pago' },
                                    { key: 'log', checked: incluirLogistica, set: setIncluirLogistica, label: 'Bultos y horario' }
                                ].map((tog) => (
                                    <label key={tog.key} className="row gap-xs text-xs" style={{ cursor: 'pointer', fontWeight: 600 }}>
                                        <input
                                            type="checkbox"
                                            checked={tog.checked}
                                            onChange={(e) => {
                                                tog.set(e.target.checked);
                                                setTextoEditado(null);
                                            }}
                                        />
                                        <span>{tog.label}</span>
                                    </label>
                                ))}
                            </div>

                            <div className="field">
                                <div className="spread">
                                    <label>Texto del mensaje</label>
                                    {textoEditado !== null && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => setTextoEditado(null)}
                                            style={{ fontSize: 11.5 }}
                                        >
                                            ↺ Restaurar automático
                                        </button>
                                    )}
                                </div>
                                <textarea
                                    rows={8}
                                    value={textoFinal}
                                    onChange={(e) => setTextoEditado(e.target.value)}
                                    style={{ width: '100%', fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.4 }}
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </Modal>
    );
}
