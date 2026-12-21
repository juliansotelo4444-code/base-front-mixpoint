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

function formatearBloquePedido(r, idx, opts) {
    const lines = [];
    const header = idx !== null
        ? `*${idx + 1}) ${r.numero || `#${r.id}`} — ${r.cliente_nombre || 'Cliente'}*`
        : `*Pedido ${r.numero || `#${r.id}`} — ${r.cliente_nombre || 'Cliente'}*`;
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
        const pagado = Boolean(r.pago_validado) || r.estado_pago === 'pagado';
        if (pagado) {
            lines.push('✅ Pago: *PAGADO*');
        } else if (r.estado_pago === 'cuenta_corriente') {
            lines.push(`📑 Pago: A cuenta corriente (${fmtMoney(r.total)})`);
        } else if (r.estado_pago === 'bonificado') {
            lines.push('🎁 Pago: Bonificado');
        } else if (r.estado_pago === 'parcial') {
            lines.push(`🌓 Pago: Parcial (total ${fmtMoney(r.total)})`);
        } else {
            lines.push(`⏳ Pago: *PENDIENTE* (${fmtMoney(r.total)})`);
        }
    }

    if (opts.incluirProductos) {
        const items = Array.isArray(r.items) ? r.items : [];
        if (items.length > 0) {
            lines.push('🛒 *Productos:*');
            for (const it of items) {
                const cant = Number(it.cantidad) || 0;
                const u = it.unidad_medida || 'kg';
                const nom = it.producto_nombre || it.nombre || `Producto #${it.producto_id}`;
                lines.push(`  • ${cant} ${u} — ${nom}`);
            }
        } else {
            lines.push('🛒 Productos: (sin detalle cargado)');
        }
    }

    if (opts.incluirMaps) {
        const stopUrl = buildGoogleMapsSingleStopUrl(r);
        if (stopUrl) {
            lines.push(`🗺️ Ubicación: ${stopUrl}`);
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
    const [incluirProductos, setIncluirProductos] = useState(true);
    const [incluirMaps, setIncluirMaps] = useState(true);
    const [incluirContacto, setIncluirContacto] = useState(true);
    const [incluirPago, setIncluirPago] = useState(true);
    const [incluirLogistica, setIncluirLogistica] = useState(true);
    const [textoEditado, setTextoEditado] = useState(null);
    const [feedback, setFeedback] = useState('');
    const [errorCarga, setErrorCarga] = useState('');

    // Cargar detalles completos (items) en UNA sola llamada batch
    useEffect(() => {
        if (!isOpen) return undefined;
        let cancelado = false;
        setTextoEditado(null);
        setFeedback('');
        setErrorCarga('');

        const ids = (remitos || []).map((r) => Number(r?.id)).filter((n) => Number.isFinite(n) && n > 0);
        if (ids.length === 0) {
            setDetalles([]);
            return undefined;
        }

        // Autoseleccionar conductor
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
            const fallbackFromProps = () => (remitos || []).map((r) => ({ ...r }));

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
                // Preservar EXACTAMENTE el orden recibido en props
                const ordenados = (remitos || []).map((r) => {
                    const full = mapDet.get(Number(r.id));
                    return full ? { ...r, ...full } : { ...r };
                });
                setDetalles(ordenados);
            } catch {
                const locales = await Promise.all(ids.map((id) => getLocalOrderById(id)));
                const mapLocal = new Map(locales.filter(Boolean).map((o) => [Number(o.id), o]));
                if (!cancelado) {
                    setDetalles(fallbackFromProps().map((r) => ({ ...r, ...(mapLocal.get(Number(r.id)) || {}) })));
                    setErrorCarga('Mostrando datos en caché local (no se pudo refrescar el detalle de productos).');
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

    const mensajeGenerado = useMemo(() => {
        if (detalles.length === 0) return '';
        const saludo = driverNombre ? `Hola *${driverNombre}*!` : 'Hola!';
        if (detalles.length === 1) {
            const head = `${saludo} Te paso el detalle del pedido para entregar${titulo ? ` (${titulo})` : ''}:`;
            return `${head}\n\n${formatearBloquePedido(detalles[0], null, opts)}`;
        }

        const totalBultos = detalles.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const totalKg = Math.round(detalles.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
        const headerLines = [
            `${saludo} Te paso la hoja de reparto${titulo ? ` — *${titulo}*` : ''}`,
            `Resumen: *${detalles.length} pedido(s)* · *${totalBultos} bulto(s)*${totalKg > 0 ? ` · *${totalKg} kg*` : ''}`
        ];

        if (opts.incluirMaps && tramosCalculados.length > 0) {
            headerLines.push('');
            headerLines.push('🧭 *Links de ruta (Google Maps):*');
            for (const tr of tramosCalculados) {
                if (tr.url) {
                    const label = tramosCalculados.length > 1
                        ? `Tramo ${tr.tramo} (paradas ${tr.desde}–${tr.hasta})`
                        : `Ruta completa (${tr.cantidad} paradas)`;
                    headerLines.push(`• ${label}: ${tr.url}`);
                }
            }
        }

        const blocks = detalles.map((r, idx) => formatearBloquePedido(r, idx, opts));
        return `${headerLines.join('\n')}\n\n${blocks.join('\n\n──────────\n\n')}`;
    }, [detalles, driverNombre, titulo, opts, tramosCalculados]);

    const textoFinal = textoEditado !== null ? textoEditado : mensajeGenerado;
    const mensajeEsLargo = textoFinal.length > 3200;

    const buildMensajeTramo = (tr) => {
        const saludo = driverNombre ? `Hola *${driverNombre}*!` : 'Hola!';
        const paradasTramo = Array.isArray(tr.paradas) && tr.paradas.length > 0
            ? tr.paradas.map((p) => detalles.find((d) => Number(d.id) === Number(p.id)) || p)
            : detalles.slice(tr.desde - 1, tr.hasta);

        const lines = [
            `${saludo} *Tramo ${tr.tramo} (paradas ${tr.desde}–${tr.hasta})*${titulo ? ` · ${titulo}` : ''}`,
            `Sale desde: ${tr.origenLabel || 'Depósito Mix Point'}`
        ];
        if (opts.incluirMaps && tr.url) {
            lines.push(`🗺️ Abrir recorrido en Google Maps: ${tr.url}`);
        }
        const blocks = paradasTramo.map((r, i) => formatearBloquePedido(r, (tr.desde - 1) + i, opts));
        return `${lines.join('\n')}\n\n${blocks.join('\n\n──────────\n\n')}`;
    };

    const handleCopiar = async (txt, msgOk = 'Mensaje copiado al portapapeles.') => {
        const ok = await copiarTextoSeguro(txt);
        setFeedback(ok ? `✅ ${msgOk}` : '⚠️ No se pudo copiar automáticamente.');
        setTimeout(() => setFeedback(''), 3500);
    };

    if (!isOpen) return null;

    return (
        <Modal
            title={`📲 Enviar al conductor${titulo ? ` · ${titulo}` : ''}`}
            onClose={onClose}
            width={720}
        >
            <div className="stack gap-md">
                {errorCarga && <div className="alert-banner" style={{ background: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}>{errorCarga}</div>}
                {feedback && <div className="alert-banner" style={{ background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0', fontWeight: 700 }}>{feedback}</div>}

                {/* CONDUCTOR Y WHATSAPP */}
                <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
                    <div className="field">
                        <label>Conductor</label>
                        <select value={driverId} onChange={(e) => handleChangeDriver(e.target.value)}>
                            <option value="">Elegir conductor (opcional)…</option>
                            {usuariosEquipo.map((u) => (
                                <option key={u.id} value={u.id}>{u.nombre}</option>
                            ))}
                        </select>
                    </div>
                    <div className="field">
                        <label>📱 WhatsApp del conductor</label>
                        <input
                            type="tel"
                            value={telefono}
                            onChange={(e) => handleChangeTelefono(e.target.value)}
                            placeholder="Ej: 11 5555-6666 (se guarda solo)"
                        />
                        <span className="text-xs muted">
                            {telefono.trim()
                                ? 'Se abrirá directo en el chat de este número.'
                                : 'Si lo dejás vacío, WhatsApp te deja elegir el contacto.'}
                        </span>
                    </div>
                </div>

                {/* QUÉ INCLUIR EN EL MENSAJE */}
                <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--color-surface-sunken)',
                    border: '1px solid var(--color-border)'
                }}>
                    <span className="text-xs muted" style={{ fontWeight: 700, width: '100%' }}>
                        ¿Qué datos querés incluir?
                    </span>
                    {[
                        { key: 'prod', checked: incluirProductos, set: setIncluirProductos, label: '🛒 Productos y cantidades' },
                        { key: 'maps', checked: incluirMaps, set: setIncluirMaps, label: '🗺️ Links Google Maps' },
                        { key: 'cont', checked: incluirContacto, set: setIncluirContacto, label: '📍 Dirección y tel. cliente' },
                        { key: 'pago', checked: incluirPago, set: setIncluirPago, label: '💳 Estado de pago' },
                        { key: 'log', checked: incluirLogistica, set: setIncluirLogistica, label: '📦 Bultos, horario y notas' }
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

                {/* VISTA PREVIA EDITABLE */}
                <div className="field">
                    <div className="spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <label>
                            Vista previa del mensaje {loading ? '(cargando productos…)' : `(${textoFinal.length} caracteres)`}
                        </label>
                        {textoEditado !== null && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setTextoEditado(null)}
                                style={{ padding: '2px 8px', fontSize: 11.5 }}
                            >
                                ↺ Restaurar automático
                            </button>
                        )}
                    </div>
                    <textarea
                        rows={detalles.length === 1 ? 10 : 11}
                        value={loading ? 'Cargando detalle completo de productos…' : textoFinal}
                        disabled={loading}
                        onChange={(e) => setTextoEditado(e.target.value)}
                        style={{
                            width: '100%',
                            fontFamily: 'var(--font-mono)',
                            fontSize: 12,
                            lineHeight: 1.45,
                            resize: 'vertical'
                        }}
                    />
                </div>

                {/* AVISO SI EL MENSAJE ES MUY LARGO O TIENE VARIOS TRAMOS */}
                {(mensajeEsLargo || tramosCalculados.length > 1) && (
                    <div style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: '#EFF6FF',
                        border: '1px solid #BFDBFE',
                        fontSize: 12.5,
                        color: '#1E3A8A'
                    }}>
                        <div style={{ fontWeight: 700, marginBottom: 6 }}>
                            {mensajeEsLargo
                                ? '⚠️ El mensaje es largo para un solo WhatsApp. Podés mandarlo separado por tramo o pedido por pedido:'
                                : '🧭 Esta ruta tiene varios tramos. Podés mandar cada tramo por separado:'}
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {tramosCalculados.map((tr) => (
                                <a
                                    key={tr.tramo}
                                    href={buildWhatsAppUrl(telefono, buildMensajeTramo(tr))}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn btn-sm"
                                    style={{ background: '#059669', color: '#FFFFFF', border: 'none', textDecoration: 'none', fontWeight: 700 }}
                                >
                                    📲 Enviar Tramo {tr.tramo} ({tr.desde}–{tr.hasta})
                                </a>
                            ))}
                        </div>
                    </div>
                )}

                {/* BOTONES PRINCIPALES DE ENVÍO */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <a
                            href={buildWhatsAppUrl(telefono, textoFinal)}
                            target="_blank"
                            rel="noreferrer"
                            className="btn"
                            style={{
                                background: '#16A34A',
                                color: '#FFFFFF',
                                border: 'none',
                                fontWeight: 800,
                                textDecoration: 'none',
                                opacity: loading ? 0.6 : 1,
                                pointerEvents: loading ? 'none' : 'auto'
                            }}
                        >
                            📲 Enviar por WhatsApp
                        </a>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={loading || !textoFinal}
                            onClick={() => handleCopiar(textoFinal)}
                            style={{ fontWeight: 700 }}
                        >
                            📋 Copiar mensaje
                        </button>
                    </div>
                    <button type="button" className="btn btn-ghost" onClick={onClose}>
                        Cerrar
                    </button>
                </div>

                {/* ENVÍO INDIVIDUAL PEDIDO POR PEDIDO */}
                {detalles.length > 1 && (
                    <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12 }}>
                        <div className="text-xs muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 8 }}>
                            O mandá cada pedido por separado (1 clic):
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 140, overflowY: 'auto' }}>
                            {detalles.map((r, idx) => {
                                const msgOne = `${driverNombre ? `Hola *${driverNombre}*! ` : ''}Detalle parada #${idx + 1}:\n\n${formatearBloquePedido(r, null, opts)}`;
                                return (
                                    <a
                                        key={r.id}
                                        href={buildWhatsAppUrl(telefono, msgOne)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn btn-secondary btn-sm"
                                        style={{ textDecoration: 'none', fontSize: 12, fontWeight: 600 }}
                                        title={`Enviar solo ${r.numero} (${r.cliente_nombre}) por WhatsApp`}
                                    >
                                        📲 #{idx + 1} {r.numero} · {r.cliente_nombre}
                                    </a>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
