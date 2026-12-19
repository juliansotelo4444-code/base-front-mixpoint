import { useEffect, useState, useCallback, useRef } from 'react';
import client from '../api/client';
import Modal from '../components/Modal';
import RemitoImprimible from '../components/RemitoImprimible';
import VoiceSearchButton from '../components/VoiceSearchButton';
import { IconBuscar } from '../components/Icons';
import { formatearFecha, formatearHora } from '../utils/fechas';
import useKanbanSocket from '../hooks/useKanbanSocket';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(n || 0);

function extraerHorarioEntrega(notas) {
    if (!notas) return '';
    const m = String(notas).match(/\[Horario preferido:\s*([^\]]+)\]/i) || String(notas).match(/Horario preferido:\s*([^|\]]+)/i);
    return m ? m[1].trim() : '';
}

function normalizarNombreWeb(str) {
    return String(str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function formatItemWeb(it) {
    if (it.es_de_remito) {
        const cant = Number(it.cantidad) || 0;
        const base = `${cant} ${it.unidad_medida || 'kg'}`;
        return {
            texto: it.descripcion ? `${base} (${it.descripcion})` : base,
            esMayorista: Boolean(it.descripcion)
        };
    }

    const cant = Number(it.cantidad) || 1;
    let mult = Number(it.multiplicador) || 1;
    const escala = String(it.escala || it.escala_key || '').toLowerCase().trim();
    const nombre = String(it.nombre || '').toLowerCase();

    if (mult === 1) {
        if (escala.includes('30kg') || escala.includes('30 kg') || escala.includes('treintakg') || nombre.includes('x30kg') || nombre.includes('x 30kg')) mult = 30;
        else if (escala.includes('25kg') || escala.includes('25 kg') || escala.includes('veinticincokg') || nombre.includes('x25kg') || nombre.includes('x 25kg')) mult = 25;
        else if (escala.includes('10kg') || escala.includes('10 kg') || escala.includes('diezkg') || escala.includes('pack x10') || nombre.includes('x10kg') || nombre.includes('x 10kg')) mult = 10;
        else if (escala.includes('5kg') || escala.includes('5 kg') || escala.includes('cincokg') || escala.includes('pack x5') || nombre.includes('x5kg') || nombre.includes('x 5kg')) mult = 5;
    }

    const esUnidad = (it.unidad_medida && it.unidad_medida.toLowerCase() === 'unidad') || escala.includes('pack');
    if (mult > 1) {
        const bultoLabel = esUnidad ? (cant > 1 ? `${cant} Packs` : '1 Pack') : (cant > 1 ? `${cant} Bolsas` : '1 Bolsa');
        const totalKg = cant * mult;
        return {
            texto: `${bultoLabel} x${mult}${esUnidad ? 'u' : 'kg'} (${totalKg} ${esUnidad ? 'u' : 'kg'})`,
            esMayorista: true
        };
    }
    return {
        texto: `${cant} ${it.unidad_medida || 'kg'}`,
        esMayorista: false
    };
}


export default function PedidosWeb() {
    const [pedidos, setPedidos] = useState([]);
    const [productos, setProductos] = useState([]);
    const [pedidosUrl, setPedidosUrl] = useState('');
    const [configOpen, setConfigOpen] = useState(false);
    const [tempUrl, setTempUrl] = useState('');
    const [loading, setLoading] = useState(true);
    const [importando, setImportando] = useState(false);
    const [origen, setOrigen] = useState('base_de_datos');
    const [ultimaSync, setUltimaSync] = useState(null);
    const [generandoId, setGenerandoId] = useState(null);
    const [remitoParaImprimir, setRemitoParaImprimir] = useState(null);
    const [error, setError] = useState('');
    const [mensaje, setMensaje] = useState('');
    const [q, setQ] = useState('');
    const [filtroEstado, setFiltroEstado] = useState('todos');

    // Estados para edición editable de Pedido Web
    const [pedidoParaEditar, setPedidoParaEditar] = useState(null);
    const [guardandoEdicion, setGuardandoEdicion] = useState(false);
    const [editForm, setEditForm] = useState({
        cliente_nombre: '',
        telefono: '',
        direccion: '',
        zona: '',
        horario_entrega: '',
        metodo_pago: '',
        notas: ''
    });
    const [editItems, setEditItems] = useState([]);
    const rowKeyRef = useRef(1);
    const nextRowKey = useCallback(() => `wrow_${rowKeyRef.current++}`, []);

    const handleEventoSocket = useCallback((evento, payload) => {
        if (evento === 'pedido_web_nuevo') {
            setMensaje(`🔔 ¡Nuevo pedido web #${payload.numero} de ${payload.cliente_nombre}!`);
            cargarConfigYPedidos(true);
            setTimeout(() => setMensaje(''), 7000);
        } else if (evento === 'pedido_web_actualizado') {
            cargarConfigYPedidos(true);
        }
    }, []);

    useKanbanSocket(handleEventoSocket);

    async function cargarConfigYPedidos(silent = false) {
        if (silent && typeof document !== 'undefined' && document.hidden) return;
        if (silent && typeof navigator !== 'undefined' && !navigator.onLine) return;
        if (!silent) setLoading(true);
        setError('');
        try {
            if (silent) {
                const pedidosRes = await client.get('/integraciones/pedidos-web');
                setPedidos(pedidosRes.data.pedidos || []);
                setOrigen(pedidosRes.data.origen || 'base_de_datos');
                setUltimaSync(new Date());
                return;
            }
            const [cfgRes, pedidosRes, prodsRes] = await Promise.all([
                client.get('/integraciones/config').catch(() => ({ data: {} })),
                client.get('/integraciones/pedidos-web'),
                client.get('/productos', { params: { compact: 1 } }).catch(() => ({ data: [] }))
            ]);
            setPedidosUrl(cfgRes.data.pedidos_url || '');
            setTempUrl(cfgRes.data.pedidos_url || '');
            setPedidos(pedidosRes.data.pedidos || []);
            setOrigen(pedidosRes.data.origen || 'base_de_datos');
            setProductos(prodsRes.data || []);
            setUltimaSync(new Date());
        } catch (err) {
            if (!silent) setError(err.response?.data?.error || 'No se pudieron cargar los pedidos web.');
        } finally {
            if (!silent) setLoading(false);
        }
    }

    useEffect(() => {
        let lastSilentFetch = Date.now();
        cargarConfigYPedidos();

        // 1. Respaldo periódico cada 90s (Socket.IO ya entrega pedidos en vivo)
        const timer = setInterval(() => {
            if (document.hidden || !navigator.onLine) return;
            lastSilentFetch = Date.now();
            cargarConfigYPedidos(true);
        }, 90000);

        // 2. Refresco con throttle mínimo de 60s al volver a enfocar la ventana
        const onFocus = () => {
            if (!navigator.onLine || Date.now() - lastSilentFetch < 60000) return;
            lastSilentFetch = Date.now();
            cargarConfigYPedidos(true);
        };
        window.addEventListener('focus', onFocus);

        return () => {
            clearInterval(timer);
            window.removeEventListener('focus', onFocus);
        };
    }, []);

    function abrirModalEditar(p) {
        setPedidoParaEditar(p);
        setEditForm({
            cliente_nombre: p.nombre || '',
            telefono: p.telefono || '',
            direccion: p.direccion || '',
            zona: p.zona || '',
            horario_entrega: p.horario_entrega || extraerHorarioEntrega(p.notas) || '',
            metodo_pago: p.metodo_pago || 'No especificado',
            notas: (p.notas || '').replace(/\[Horario preferido:[^\]]+\]/gi, '').trim()
        });

        const itemsClonados = (p.items || []).map(it => {
            const cant = Number(it.cantidad) || 1;
            const pu = Number(it.precio_unitario) || 0;
            const normItNombre = normalizarNombreWeb(it.nombre);
            let prodMatch = null;
            if (it.producto_id) {
                const porId = productos.find(pr => Number(pr.id) === Number(it.producto_id));
                if (porId && (!normItNombre || normalizarNombreWeb(porId.nombre) === normItNombre)) {
                    prodMatch = porId;
                }
            }
            if (!prodMatch && normItNombre) {
                prodMatch = productos.find(pr => normalizarNombreWeb(pr.nombre) === normItNombre) || null;
            }
            return {
                _rowKey: nextRowKey(),
                producto_id: prodMatch ? prodMatch.id : '',
                codigo: (prodMatch && prodMatch.codigo) || it.codigo || '',
                nombre: it.nombre || (prodMatch ? prodMatch.nombre : ''),
                cantidad: cant,
                unidad_medida: it.unidad_medida || prodMatch?.unidad_medida || 'kg',
                precio_unitario: pu,
                subtotal: it.subtotal !== undefined && it.subtotal !== null ? Number(it.subtotal) : cant * pu,
                escala: it.escala || '',
                multiplicador: it.multiplicador || 1,
                kilos_totales: it.kilos_totales || null
            };
        });

        setEditItems(itemsClonados.length > 0 ? itemsClonados : [
            { _rowKey: nextRowKey(), producto_id: '', codigo: '', nombre: '', cantidad: 1, unidad_medida: 'kg', precio_unitario: 0, subtotal: 0 }
        ]);
    }

    function cambiarProductoItem(idx, prodId) {
        const prod = productos.find(p => p.id === Number(prodId));
        setEditItems(prev => prev.map((it, i) => {
            if (i !== idx) return it;
            if (prod) {
                const cant = Number(it.cantidad) || 1;
                const pu = Number(prod.precio_venta) || 0;
                return {
                    ...it,
                    producto_id: prod.id,
                    codigo: prod.codigo,
                    nombre: prod.nombre,
                    unidad_medida: prod.unidad_medida || 'kg',
                    precio_unitario: pu,
                    subtotal: cant * pu
                };
            }
            return {
                ...it,
                producto_id: '',
                codigo: '',
                precio_unitario: 0,
                subtotal: 0
            };
        }));
    }

    function cambiarCantidadItem(idx, cant) {
        const nCant = parseFloat(cant) || 0;
        setEditItems(prev => prev.map((it, i) => (
            i !== idx ? it : { ...it, cantidad: cant, subtotal: nCant * (Number(it.precio_unitario) || 0) }
        )));
    }

    function cambiarPrecioItem(idx, precio) {
        const nPrecio = parseFloat(precio) || 0;
        setEditItems(prev => prev.map((it, i) => (
            i !== idx ? it : { ...it, precio_unitario: precio, subtotal: (Number(it.cantidad) || 0) * nPrecio }
        )));
    }

    function agregarItem() {
        setEditItems(prev => [...prev, { _rowKey: nextRowKey(), producto_id: '', codigo: '', nombre: '', cantidad: 1, unidad_medida: 'kg', precio_unitario: 0, subtotal: 0 }]);
    }

    function eliminarItem(idx) {
        if (editItems.length === 1) {
            alert('El pedido debe tener al menos un producto.');
            return;
        }
        setEditItems(prev => prev.filter((_, i) => i !== idx));
    }

    const totalEditado = editItems.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0);

    async function guardarEdicionPedido(e) {
        e.preventDefault();
        if (!pedidoParaEditar) return;
        setGuardandoEdicion(true);
        setError('');
        try {
            const idParam = pedidoParaEditar.id || pedidoParaEditar.numero;
            const payload = {
                ...editForm,
                items: editItems.map(it => ({
                    producto_id: it.producto_id ? Number(it.producto_id) : null,
                    codigo: it.codigo,
                    nombre: it.nombre,
                    cantidad: Number(it.cantidad) || 1,
                    unidad_medida: it.unidad_medida || 'kg',
                    precio_unitario: Number(it.precio_unitario) || 0,
                    subtotal: Number(it.subtotal) || 0,
                    escala: it.escala || '',
                    multiplicador: Number(it.multiplicador) || 1,
                    kilos_totales: it.kilos_totales || null
                })),
                total: totalEditado
            };
            await client.put(`/integraciones/pedidos-web/${idParam}`, payload);
            setMensaje(`✅ Pedido #${pedidoParaEditar.numero} actualizado correctamente.`);
            setTimeout(() => setMensaje(''), 4000);
            setPedidoParaEditar(null);
            cargarConfigYPedidos();
        } catch (err) {
            setError(err.response?.data?.error || 'Error al actualizar el pedido web.');
        } finally {
            setGuardandoEdicion(false);
        }
    }

    async function importarHistoricoSheets() {
        if (!window.confirm('¿Deseas importar los pedidos registrados en tu Google Sheets histórico hacia la base de datos PostgreSQL?')) return;
        setImportando(true);
        setError('');
        try {
            const { data } = await client.post('/integraciones/importar-historico-sheets');
            setMensaje(data.mensaje || 'Histórico importado correctamente.');
            setTimeout(() => setMensaje(''), 5000);
            cargarConfigYPedidos();
        } catch (err) {
            setError(err.response?.data?.error || 'Error al importar pedidos históricos.');
        } finally {
            setImportando(false);
        }
    }

    async function guardarConfig(e) {
        e.preventDefault();
        setError('');
        try {
            await client.post('/integraciones/config', { pedidos_url: tempUrl });
            setPedidosUrl(tempUrl);
            setConfigOpen(false);
            setMensaje('Enlace de Google Sheets guardado correctamente.');
            setTimeout(() => setMensaje(''), 4000);
            cargarConfigYPedidos();
        } catch (err) {
            setError(err.response?.data?.error || 'Error al guardar la configuración.');
        }
    }

    async function emitirRemitoAutomatico(pedido) {
        setGenerandoId(pedido.numero);
        setError('');
        try {
            const horario = pedido.horario_entrega || extraerHorarioEntrega(pedido.notas);
            const obsPartes = [
                pedido.numero ? `Pedido Web ${pedido.numero}` : '',
                pedido.hora ? `Hora llegada: ${pedido.hora} hs` : '',
                horario ? `Horario entrega: ${horario}` : '',
                pedido.notas ? `Notas: ${pedido.notas}` : ''
            ].filter(Boolean);

            const { data: remito } = await client.post('/integraciones/crear-remito-desde-pedido', {
                pedido_id: pedido.id,
                pedido_numero: pedido.numero,
                fecha: pedido.fecha,
                nombre: pedido.nombre,
                telefono: pedido.telefono,
                direccion_completa: pedido.direccion_completa,
                items: pedido.items,
                productos_str: pedido.productos_str,
                horario_entrega: horario,
                observaciones: obsPartes.join(' | ')
            });

            // Abrir automáticamente la vista de impresión del remito generado (siempre fresco)
            const { data: fullRemito } = await client.get(`/remitos/${remito.id}`, { params: { _t: Date.now() } });
            setRemitoParaImprimir(fullRemito);
            cargarConfigYPedidos(true);
        } catch (err) {
            setError(err.response?.data?.error || 'Error al generar el remito para este pedido.');
        } finally {
            setGenerandoId(null);
        }
    }

    async function verRemitoExistente(remitoId) {
        try {
            const { data: fullRemito } = await client.get(`/remitos/${remitoId}`, { params: { _t: Date.now() } });
            setRemitoParaImprimir(fullRemito);
        } catch (err) {
            setError('No se pudo cargar el remito.');
        }
    }

    const pedidosFiltrados = pedidos.filter(p => {
        const matchesQ = !q || [p.numero, p.nombre, p.telefono, p.direccion, p.zona, p.productos_str, p.hora, p.horario_entrega]
            .some(v => String(v || '').toLowerCase().includes(q.toLowerCase()));

        if (!matchesQ) return false;
        if (filtroEstado === 'pendientes') return !p.remito_asociado;
        if (filtroEstado === 'emitidos') return !!p.remito_asociado;
        return true;
    });

    return (
        <div className="stack gap-lg">
            <div className="spread page-header">
                <div>
                    <div className="row gap-sm" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                        <h1 style={{ fontSize: 26, margin: 0 }}>Bandeja de Pedidos Web</h1>
                        <span className="badge" style={{
                            background: origen === 'base_de_datos' ? '#ECFDF5' : '#FFFBEB',
                            color: origen === 'base_de_datos' ? '#065F46' : '#92400E',
                            border: `1px solid ${origen === 'base_de_datos' ? '#A7F3D0' : '#FDE68A'}`,
                            fontSize: 12,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '3px 8px'
                        }}>
                            <span style={{ width: 8, height: 8, borderRadius: '50%', background: origen === 'base_de_datos' ? '#10B981' : '#F59E0B' }} />
                            {origen === 'base_de_datos' ? 'Conexión Directa Neon DB (En vivo)' : 'Google Sheets'}
                        </span>
                    </div>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        {pedidos.length} pedidos registrados · Distribuidora Mix Point (Gus-Gus)
                        {ultimaSync && (
                            <span style={{ marginLeft: 8, fontSize: 11, color: '#166534', fontWeight: 500 }}>
                                · Sincronizado: {ultimaSync.toLocaleTimeString()}
                            </span>
                        )}
                    </p>
                </div>
                <div className="row gap-sm" style={{ flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" onClick={() => cargarConfigYPedidos(false)} disabled={loading}>
                        {loading ? 'Cargando...' : '🔄 Actualizar pedidos'}
                    </button>
                </div>
            </div>

            {mensaje && <div className="alert-banner" style={{ background: 'var(--color-success-tint)', color: 'var(--color-success)' }}>{mensaje}</div>}
            {error && <div className="alert-banner error">{error}</div>}

            <div className="card">
                <div className="spread" style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap', gap: 12 }}>
                    <div className="row gap-sm" style={{ maxWidth: 420, flex: 1, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '4px 10px' }}>
                        <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                        <input
                            placeholder="Buscar por cliente, teléfono, dirección o producto…"
                            value={q}
                            onChange={e => setQ(e.target.value)}
                            style={{ border: 'none', outline: 'none', width: '100%', fontSize: 14, background: 'transparent' }}
                        />
                        <VoiceSearchButton onResult={texto => setQ(texto)} placeholder="Hablar para buscar pedidos web..." />
                    </div>
                    <div className="row gap-sm">
                        <select
                            value={filtroEstado}
                            onChange={e => setFiltroEstado(e.target.value)}
                            style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid var(--color-border-strong)', fontSize: 13 }}
                        >
                            <option value="todos">Todos los pedidos ({pedidos.length})</option>
                            <option value="pendientes">Pendientes de remito ({pedidos.filter(p => !p.remito_asociado).length})</option>
                            <option value="emitidos">Con remito emitido ({pedidos.filter(p => p.remito_asociado).length})</option>
                        </select>
                    </div>
                </div>

                {pedidosFiltrados.length === 0 && !loading ? (
                    <div className="empty-state">
                        <div className="icon">📦</div>
                        <p>No se encontraron pedidos con los filtros aplicados.</p>
                    </div>
                ) : (
                    <>
                        <div className="desktop-only-table table-wrap">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>N° Pedido</th>
                                        <th>Fecha / Hora</th>
                                        <th>Cliente y Contacto</th>
                                        <th>Destino / Entrega</th>
                                        <th>Productos solicitados</th>
                                        <th className="text-right">Total Web</th>
                                        <th>Estado</th>
                                        <th className="text-right">Acción</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {pedidosFiltrados.map((p, idx) => {
                                        const yaEmitido = !!p.remito_asociado;
                                        const esGenerando = generandoId === p.numero;

                                        return (
                                            <tr key={p.id ? `db-${p.id}` : `sh-${p.numero}-${idx}`} style={{ background: yaEmitido ? 'rgba(62, 122, 82, 0.04)' : undefined }}>
                                                <td className="mono" style={{ fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                                                    {p.numero}
                                                </td>
                                                <td className="mono text-xs" style={{ whiteSpace: 'nowrap' }}>
                                                    <div style={{ fontWeight: 600, color: 'var(--color-text-main, #1e293b)' }}>
                                                        {formatearFecha(p.fecha)}
                                                    </div>
                                                    {(p.hora || p.created_at) && (
                                                        <div style={{
                                                            marginTop: 4,
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: 4,
                                                            background: 'rgba(238, 117, 36, 0.1)',
                                                            color: '#C25E16',
                                                            border: '1px solid rgba(238, 117, 36, 0.25)',
                                                            padding: '1px 6px',
                                                            borderRadius: 4,
                                                            fontSize: 11,
                                                            fontWeight: 600
                                                        }}>
                                                            <span>🕒</span>
                                                            <span>{p.hora || formatearHora(p.created_at)} hs</span>
                                                        </div>
                                                    )}
                                                </td>
                                                <td>
                                                    <div style={{ fontWeight: 600 }}>{p.nombre}</div>
                                                    {p.metodo_pago && (
                                                        <div style={{ marginTop: 2 }}>
                                                            <span className="badge badge-neutral" style={{ fontSize: 10, padding: '1px 6px' }}>
                                                                💳 {p.metodo_pago}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {p.telefono && (() => {
                                                        const telLimpio = String(p.telefono).replace(/\D/g, '');
                                                        const telWa = telLimpio.startsWith('549') ? telLimpio : (telLimpio.length >= 10 ? `549${telLimpio}` : '5491157077061');
                                                        const waMsg = `¡Hola ${p.nombre}! Recibimos tu pedido web #${p.numero} en Mix Point.\nTotal: ${fmtMoney(p.total)}\nDatos para transferencia:\nAlias: *mixpoint2026*\nLínea oficial WhatsApp: +54 9 11 5707-7061\n¡Muchas gracias!`;

                                                        return (
                                                            <a
                                                                href={`https://wa.me/${telWa}?text=${encodeURIComponent(waMsg)}`}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="mono text-xs"
                                                                style={{ color: '#047857', background: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: 4, padding: '2px 6px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}
                                                                title="Enviar confirmación y datos de pago por WhatsApp (11 5707-7061)"
                                                            >
                                                                📲 WhatsApp
                                                            </a>
                                                        );
                                                    })()}
                                                </td>
                                                <td>
                                                    <div>{p.direccion || '—'}</div>
                                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                                        {p.zona && <span className="badge badge-neutral" style={{ fontSize: 10 }}>{p.zona}</span>}
                                                        {(p.horario_entrega || extraerHorarioEntrega(p.notas)) && (
                                                            <span className="badge" style={{ fontSize: 10, background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
                                                                🚚 Franja: {p.horario_entrega || extraerHorarioEntrega(p.notas)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {p.notas && (() => {
                                                        const notasLimpias = String(p.notas).replace(/\[Horario preferido:[^\]]+\]/gi, '').trim();
                                                        if (!notasLimpias) return null;
                                                        return (
                                                            <div className="muted text-xs" style={{ marginTop: 4, fontStyle: 'italic', maxWidth: 220 }}>
                                                                📝 {notasLimpias}
                                                            </div>
                                                        );
                                                    })()}
                                                </td>
                                                <td style={{ maxWidth: 320 }}>
                                                    <div style={{ fontSize: 12, lineHeight: 1.4 }}>
                                                        {Array.isArray(p.items) && p.items.length > 0 ? (
                                                            p.items.map((it, itIdx) => {
                                                                const info = formatItemWeb(it);
                                                                return (
                                                                    <div key={itIdx} style={{ marginBottom: 2 }}>
                                                                        <strong style={info.esMayorista ? { color: '#92400e', background: '#fef3c7', padding: '1px 5px', borderRadius: 3, display: 'inline-block' } : {}}>
                                                                            {info.texto}
                                                                        </strong> × {it.nombre || 'Producto'}
                                                                    </div>
                                                                );
                                                            })
                                                        ) : p.productos_str ? (
                                                            <div style={{ fontSize: 12, color: 'var(--color-text-main, #334155)', lineHeight: 1.35 }}>
                                                                {String(p.productos_str).split('|').map((s, i) => (
                                                                    <div key={i} style={{ marginBottom: 2 }}>• {s.trim()}</div>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="muted" style={{ fontStyle: 'italic', fontSize: 12 }}>Sin productos especificados</span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="text-right mono" style={{ fontWeight: 700, fontSize: 13.5 }}>
                                                    {fmtMoney(p.total)}
                                                </td>
                                                <td>
                                                    {yaEmitido ? (
                                                        <span className="badge badge-success" style={{ fontSize: 11 }}>
                                                            Emitido ({p.remito_asociado.numero})
                                                        </span>
                                                    ) : (
                                                        <span className="badge badge-warning" style={{ fontSize: 11 }}>
                                                            Pendiente
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="text-right" style={{ whiteSpace: 'nowrap' }}>
                                                    {yaEmitido ? (
                                                        <button
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={() => verRemitoExistente(p.remito_asociado.id)}
                                                        >
                                                            🖨️ Ver Remito
                                                        </button>
                                                    ) : (
                                                        <div className="row gap-xs" style={{ justifyContent: 'flex-end' }}>
                                                            <button
                                                                className="btn btn-secondary btn-sm"
                                                                onClick={() => abrirModalEditar(p)}
                                                                title="Editar datos, entrega o productos antes de emitir remito"
                                                            >
                                                                ✏️ Editar
                                                            </button>
                                                            <button
                                                                className="btn btn-primary btn-sm"
                                                                onClick={() => emitirRemitoAutomatico(p)}
                                                                disabled={esGenerando}
                                                            >
                                                                {esGenerando ? 'Generando...' : '⚡ Emitir Remito'}
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* TARJETAS OPTIMIZADAS PARA CELULARES */}
                        <div className="mobile-only-cards" style={{ padding: '12px' }}>
                            {pedidosFiltrados.map((p, idx) => {
                                const yaEmitido = !!p.remito_asociado;
                                const esGenerando = generandoId === p.numero;
                                const telLimpio = String(p.telefono || '').replace(/\D/g, '');
                                const telWa = telLimpio.startsWith('549') ? telLimpio : (telLimpio.length >= 10 ? `549${telLimpio}` : '5491157077061');
                                const waMsg = `¡Hola ${p.nombre}! Recibimos tu pedido web #${p.numero} en Mix Point.\nTotal: ${fmtMoney(p.total)}\nDatos para transferencia:\nAlias: *mixpoint2026*\nLínea oficial WhatsApp: +54 9 11 5707-7061\n¡Muchas gracias!`;
                                const notasLimpias = p.notas ? String(p.notas).replace(/\[Horario preferido:[^\]]+\]/gi, '').trim() : '';
                                const franja = p.horario_entrega || extraerHorarioEntrega(p.notas);

                                return (
                                    <div
                                        key={p.id ? `mob-db-${p.id}` : `mob-sh-${p.numero}-${idx}`}
                                        className="remito-mobile-card"
                                        style={{ borderLeft: `4px solid ${yaEmitido ? '#10B981' : '#F59E0B'}` }}
                                    >
                                        <div className="remito-mobile-header" style={{ flexWrap: 'wrap', gap: 6 }}>
                                            <div className="row gap-xs" style={{ alignItems: 'center' }}>
                                                <strong className="mono" style={{ fontSize: 15, color: 'var(--color-primary-dark)' }}>
                                                    {p.numero}
                                                </strong>
                                                <span className="mono text-xs muted">
                                                    · {formatearFecha(p.fecha)} {(p.hora || p.created_at) ? `${p.hora || formatearHora(p.created_at)} hs` : ''}
                                                </span>
                                            </div>
                                            {yaEmitido ? (
                                                <span className="badge badge-success" style={{ fontSize: 11 }}>
                                                    Emitido ({p.remito_asociado.numero})
                                                </span>
                                            ) : (
                                                <span className="badge badge-warning" style={{ fontSize: 11 }}>
                                                    Pendiente
                                                </span>
                                            )}
                                        </div>

                                        <div className="remito-mobile-body">
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                                                <div style={{ fontWeight: 700, fontSize: 15 }}>{p.nombre}</div>
                                                <div className="mono" style={{ fontWeight: 800, fontSize: 16, color: 'var(--color-primary-dark)' }}>
                                                    {fmtMoney(p.total)}
                                                </div>
                                            </div>

                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                                {p.metodo_pago && (
                                                    <span className="badge badge-neutral" style={{ fontSize: 10.5 }}>💳 {p.metodo_pago}</span>
                                                )}
                                                {p.zona && (
                                                    <span className="badge badge-neutral" style={{ fontSize: 10.5 }}>📍 {p.zona}</span>
                                                )}
                                                {franja && (
                                                    <span className="badge" style={{ fontSize: 10.5, background: '#FEF3C7', color: '#92400E', border: '1px solid #FDE68A' }}>
                                                        🚚 {franja}
                                                    </span>
                                                )}
                                            </div>

                                            {p.direccion && (
                                                <div className="text-xs muted">🏠 {p.direccion}</div>
                                            )}

                                            {notasLimpias && (
                                                <div className="text-xs muted" style={{ fontStyle: 'italic' }}>📝 {notasLimpias}</div>
                                            )}

                                            <div style={{
                                                background: 'var(--color-surface-sunken)',
                                                borderRadius: 8,
                                                padding: '8px 10px',
                                                marginTop: 4,
                                                fontSize: 12.5,
                                                lineHeight: 1.45
                                            }}>
                                                {Array.isArray(p.items) && p.items.length > 0 ? (
                                                    p.items.map((it, itIdx) => {
                                                        const info = formatItemWeb(it);
                                                        return (
                                                            <div key={itIdx} style={{ marginBottom: 2 }}>
                                                                • <strong style={info.esMayorista ? { color: '#92400e', background: '#fef3c7', padding: '1px 5px', borderRadius: 3 } : {}}>
                                                                    {info.texto}
                                                                </strong> × {it.nombre || 'Producto'}
                                                            </div>
                                                        );
                                                    })
                                                ) : p.productos_str ? (
                                                    String(p.productos_str).split('|').map((s, i) => (
                                                        <div key={i} style={{ marginBottom: 2 }}>• {s.trim()}</div>
                                                    ))
                                                ) : (
                                                    <span className="muted">Sin productos especificados</span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="remito-mobile-actions">
                                            {p.telefono && (
                                                <a
                                                    href={`https://wa.me/${telWa}?text=${encodeURIComponent(waMsg)}`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="btn btn-secondary btn-sm"
                                                    style={{ color: '#047857', borderColor: '#A7F3D0', background: '#ECFDF5', textDecoration: 'none' }}
                                                >
                                                    📲 WhatsApp
                                                </a>
                                            )}
                                            {yaEmitido ? (
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    onClick={() => verRemitoExistente(p.remito_asociado.id)}
                                                >
                                                    🖨️ Ver Remito
                                                </button>
                                            ) : (
                                                <>
                                                    <button
                                                        className="btn btn-secondary btn-sm"
                                                        onClick={() => abrirModalEditar(p)}
                                                    >
                                                        ✏️ Editar
                                                    </button>
                                                    <button
                                                        className="btn btn-primary btn-sm"
                                                        onClick={() => emitirRemitoAutomatico(p)}
                                                        disabled={esGenerando}
                                                    >
                                                        {esGenerando ? 'Generando...' : '⚡ Emitir Remito'}
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>

            {/* MODAL EDICIÓN DE PEDIDO WEB */}
            {pedidoParaEditar && (
                <Modal
                    title={`✏️ Editar Pedido Web #${pedidoParaEditar.numero}`}
                    onClose={() => setPedidoParaEditar(null)}
                    width={850}
                >
                    <form onSubmit={guardarEdicionPedido} className="stack gap-md">
                        <div className="grid grid-2 gap-md">
                            <div className="field">
                                <label>Cliente / Contacto</label>
                                <input
                                    required
                                    value={editForm.cliente_nombre}
                                    onChange={e => setEditForm({ ...editForm, cliente_nombre: e.target.value })}
                                    placeholder="Nombre completo del cliente"
                                />
                            </div>
                            <div className="field">
                                <label>Teléfono / WhatsApp</label>
                                <input
                                    value={editForm.telefono}
                                    onChange={e => setEditForm({ ...editForm, telefono: e.target.value })}
                                    placeholder="Ej: 11 6787-3243"
                                />
                            </div>
                        </div>

                        <div className="grid grid-3 gap-md">
                            <div className="field" style={{ gridColumn: 'span 2' }}>
                                <label>Dirección de Entrega</label>
                                <input
                                    value={editForm.direccion}
                                    onChange={e => setEditForm({ ...editForm, direccion: e.target.value })}
                                    placeholder="Calle, número, depto / timbre"
                                />
                            </div>
                            <div className="field">
                                <label>Zona / Localidad</label>
                                <input
                                    value={editForm.zona}
                                    onChange={e => setEditForm({ ...editForm, zona: e.target.value })}
                                    placeholder="Ej: CABA / Ramos Mejía"
                                />
                            </div>
                        </div>

                        <div className="grid grid-2 gap-md">
                            <div className="field">
                                <label>🚚 Franja Horaria de Entrega</label>
                                <input
                                    value={editForm.horario_entrega}
                                    onChange={e => setEditForm({ ...editForm, horario_entrega: e.target.value })}
                                    placeholder="Ej: 14:00 a 18:00 hs / Mañana"
                                />
                            </div>
                            <div className="field">
                                <label>💳 Método de Pago</label>
                                <input
                                    value={editForm.metodo_pago}
                                    onChange={e => setEditForm({ ...editForm, metodo_pago: e.target.value })}
                                    placeholder="Ej: Transferencia / Efectivo contraentrega"
                                />
                            </div>
                        </div>

                        <div className="field">
                            <label>Notas / Indicaciones del Cliente</label>
                            <input
                                value={editForm.notas}
                                onChange={e => setEditForm({ ...editForm, notas: e.target.value })}
                                placeholder="Observaciones especiales para el reparto"
                            />
                        </div>

                        <div style={{ marginTop: 8, borderTop: '1px solid var(--color-border)', paddingTop: 14 }}>
                            <div className="spread" style={{ marginBottom: 8, alignItems: 'center' }}>
                                <label style={{ fontWeight: 700, fontSize: 14, margin: 0 }}>📦 Productos del Pedido</label>
                                <button type="button" className="btn btn-secondary btn-sm" onClick={agregarItem}>
                                    + Agregar Producto
                                </button>
                            </div>

                            <div className="table-wrap">
                                <table className="data-table" style={{ fontSize: 13, minWidth: 540 }}>
                                    <thead>
                                        <tr>
                                            <th>Producto (Catálogo Mix Point)</th>
                                            <th style={{ width: 90 }}>Cant.</th>
                                            <th style={{ width: 70 }}>Unidad</th>
                                            <th style={{ width: 120 }}>P. Unitario</th>
                                            <th style={{ width: 120 }} className="text-right">Subtotal</th>
                                            <th style={{ width: 45 }}></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {editItems.map((item, idx) => (
                                            <tr key={item._rowKey || idx}>
                                                <td>
                                                    <select
                                                        value={item.producto_id || ''}
                                                        onChange={e => cambiarProductoItem(idx, e.target.value)}
                                                        style={{ width: '100%', padding: '6px 8px', fontSize: 13 }}
                                                    >
                                                        <option value="">
                                                            {item.nombre ? `Manual: ${item.nombre}` : '— Seleccionar producto —'}
                                                        </option>
                                                        {productos.map(p => (
                                                            <option key={p.id} value={p.id}>
                                                                {p.codigo ? `[${p.codigo}] ` : ''}{p.nombre} ({fmtMoney(p.precio_venta)})
                                                            </option>
                                                        ))}
                                                    </select>
                                                    {!item.producto_id && (
                                                        <input
                                                            type="text"
                                                            value={item.nombre}
                                                            onChange={e => {
                                                                const val = e.target.value;
                                                                setEditItems(prev => prev.map((it, i) => (i === idx ? { ...it, nombre: val } : it)));
                                                            }}
                                                            placeholder="Nombre personalizado del producto..."
                                                            style={{ marginTop: 4, width: '100%', fontSize: 12, padding: '4px 6px' }}
                                                        />
                                                    )}
                                                </td>
                                                <td>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0.01"
                                                        value={item.cantidad}
                                                        onChange={e => cambiarCantidadItem(idx, e.target.value)}
                                                        required
                                                        style={{ width: '100%', padding: '6px', fontSize: 13 }}
                                                    />
                                                </td>
                                                <td>
                                                    <select
                                                        value={item.unidad_medida || 'kg'}
                                                        onChange={e => {
                                                            const val = e.target.value;
                                                            setEditItems(prev => prev.map((it, i) => (i === idx ? { ...it, unidad_medida: val } : it)));
                                                        }}
                                                        style={{ width: '100%', padding: '6px', fontSize: 13 }}
                                                    >
                                                        <option value="kg">kg</option>
                                                        <option value="u">u</option>
                                                        <option value="caja">caja</option>
                                                        <option value="bolsa">bolsa</option>
                                                    </select>
                                                </td>
                                                <td>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        value={item.precio_unitario}
                                                        onChange={e => cambiarPrecioItem(idx, e.target.value)}
                                                        required
                                                        style={{ width: '100%', padding: '6px', fontSize: 13 }}
                                                    />
                                                </td>
                                                <td className="text-right mono" style={{ fontWeight: 600, verticalAlign: 'middle' }}>
                                                    {fmtMoney(item.subtotal)}
                                                </td>
                                                <td className="text-center" style={{ verticalAlign: 'middle' }}>
                                                    <button
                                                        type="button"
                                                        className="btn btn-ghost btn-sm"
                                                        onClick={() => eliminarItem(idx)}
                                                        title="Eliminar producto"
                                                        style={{ color: 'var(--color-danger)', padding: '2px 6px' }}
                                                    >
                                                        ✕
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                                <div style={{ background: 'var(--color-surface)', padding: '10px 16px', borderRadius: 8, border: '1px solid var(--color-border)', textAlign: 'right', minWidth: 220 }}>
                                    <div className="muted text-xs">Total del Pedido Web</div>
                                    <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                                        {fmtMoney(totalEditado)}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 14, borderTop: '1px solid var(--color-border)', paddingTop: 14 }}>
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => setPedidoParaEditar(null)}
                                disabled={guardandoEdicion}
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={guardandoEdicion}
                            >
                                {guardandoEdicion ? 'Guardando...' : '💾 Guardar Cambios'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* MODAL CONFIGURACIÓN SHEETS */}
            {configOpen && (
                <Modal title="Configurar Google Sheet de Pedidos Web" onClose={() => setConfigOpen(false)} width={600}>
                    <form onSubmit={guardarConfig} className="stack gap-md">
                        <p className="text-sm muted">
                            Pegá el enlace de la planilla donde la web registra las compras. El sistema actualizará automáticamente los pedidos recibidos.
                        </p>
                        <div className="field">
                            <label>Enlace compartido de Google Sheets</label>
                            <input
                                required
                                placeholder="https://docs.google.com/spreadsheets/d/.../edit?usp=sharing"
                                value={tempUrl}
                                onChange={e => setTempUrl(e.target.value)}
                                autoFocus
                            />
                        </div>
                        <div className="row gap-sm" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setConfigOpen(false)}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn btn-primary">
                                Guardar y Sincronizar
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* VISTA IMPRIMIBLE DEL REMITO GENERADO */}
            {remitoParaImprimir && (
                <RemitoImprimible
                    remito={remitoParaImprimir}
                    onClose={() => setRemitoParaImprimir(null)}
                />
            )}
        </div>
    );
}
