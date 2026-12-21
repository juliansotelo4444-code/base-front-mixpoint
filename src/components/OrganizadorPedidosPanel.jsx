import { useState, useMemo, useEffect } from 'react';
import client from '../api/client';
import { getFechaHoyLocal, formatearFecha } from '../utils/fechas';
import {
    ZONAS_MACRO,
    FRANJAS_HORARIAS,
    getFranjaInfo,
    clasificarMacroZona,
    extraerLocalidadDeDireccion
} from '../utils/geocoding';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
}).format(Number(n) || 0);

const ESTADO_BADGE = {
    pendiente: { label: 'Pendiente', bg: '#FEF3C7', color: '#92400E' },
    en_preparacion: { label: 'En Prep.', bg: '#DBEAFE', color: '#1E40AF' },
    esperando_pago: { label: 'Esp. Pago', bg: '#EDE9FE', color: '#5B21B6' },
    en_camino: { label: 'En Camino', bg: '#FFEDD5', color: '#C2410C' }
};

function sinAcentos(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function getFechaMananaLocal() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export default function OrganizadorPedidosPanel({
    remitos = [],
    usuariosEquipo = [],
    rutasPredeterminadas = [],
    onUpdated,
    onVerMaterialesGrupo,
    onArmarTramos,
    onEnviarConductor,
    onVerRemito
}) {
    const [agruparPor, setAgruparPor] = useState('zona'); // 'zona' | 'repartidor' | 'dia'
    const [grupoActivo, setGrupoActivo] = useState(''); // clave del grupo o '__todos__'
    const [acordeonAbierto, setAcordeonAbierto] = useState({});
    const [busqueda, setBusqueda] = useState('');
    const [filtroDia, setFiltroDia] = useState('todos'); // 'todos' | 'hoy' | 'manana' | 'sin_fecha'
    const [soloSinChofer, setSoloSinChofer] = useState(false);
    const [seleccionados, setSeleccionados] = useState([]);
    const [guardandoId, setGuardandoId] = useState(null);
    const [aplicandoLote, setAplicandoLote] = useState(false);
    const [programandoId, setProgramandoId] = useState(null);
    const [horariosDraft, setHorariosDraft] = useState({});
    const [aviso, setAviso] = useState('');

    // Formulario de edición en lote
    const [loteRepartidor, setLoteRepartidor] = useState('');
    const [loteFecha, setLoteFecha] = useState('');
    const [loteFranja, setLoteFranja] = useState('');
    const [loteZona, setLoteZona] = useState('');

    const hoy = getFechaHoyLocal();
    const manana = getFechaMananaLocal();
    const qNorm = useMemo(() => sinAcentos(busqueda), [busqueda]);

    const pedidosFiltrados = useMemo(() => {
        return remitos.filter((r) => {
            const fechaProg = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
            if (filtroDia === 'hoy' && fechaProg !== hoy) return false;
            if (filtroDia === 'manana' && fechaProg !== manana) return false;
            if (filtroDia === 'sin_fecha' && Boolean(fechaProg)) return false;
            if (soloSinChofer && r.repartidor_asignado_id) return false;
            if (qNorm) {
                const hay = (
                    sinAcentos(r.numero).includes(qNorm) ||
                    sinAcentos(r.cliente_nombre).includes(qNorm) ||
                    sinAcentos(r.direccion_entrega).includes(qNorm) ||
                    sinAcentos(r.cliente_direccion).includes(qNorm) ||
                    sinAcentos(r.cliente_localidad).includes(qNorm) ||
                    sinAcentos(r.repartidor_nombre).includes(qNorm)
                );
                if (!hay) return false;
            }
            return true;
        });
    }, [remitos, filtroDia, soloSinChofer, qNorm, hoy, manana]);

    const grupos = useMemo(() => {
        const map = new Map();

        for (const r of pedidosFiltrados) {
            let clave = '';
            let titulo = '';
            let ordenGrupo = 50;

            if (agruparPor === 'zona') {
                clave = clasificarMacroZona(r);
                titulo = `📍 ${clave}`;
                ordenGrupo = ZONAS_MACRO.indexOf(clave);
                if (ordenGrupo < 0) ordenGrupo = 99;
            } else if (agruparPor === 'dia') {
                const f = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
                if (!f) {
                    clave = 'sin_fecha';
                    titulo = '📅 Sin día';
                    ordenGrupo = 99999999;
                } else if (f === hoy) {
                    clave = f;
                    titulo = `📅 HOY (${formatearFecha(f)})`;
                    ordenGrupo = 1;
                } else if (f === manana) {
                    clave = f;
                    titulo = `📅 MAÑANA (${formatearFecha(f)})`;
                    ordenGrupo = 2;
                } else {
                    clave = f;
                    titulo = `📅 ${formatearFecha(f)}`;
                    ordenGrupo = Number(f.replace(/-/g, '')) || 500;
                }
            } else {
                clave = r.repartidor_asignado_id ? String(r.repartidor_asignado_id) : 'sin_asignar';
                titulo = r.repartidor_nombre ? `🚚 ${r.repartidor_nombre}` : '🟡 Sin chofer';
                ordenGrupo = r.repartidor_asignado_id ? 10 : 999;
            }

            if (!map.has(clave)) {
                map.set(clave, { clave, titulo, ordenGrupo, remitos: [] });
            }
            map.get(clave).remitos.push(r);
        }

        return Array.from(map.values())
            .map((g) => {
                const totalBultos = g.remitos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
                const totalKg = Math.round(g.remitos.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
                const totalImporte = g.remitos.reduce((acc, r) => acc + (Number(r.total) || 0), 0);
                const sinChofer = g.remitos.filter((r) => !r.repartidor_asignado_id).length;
                return { ...g, totalBultos, totalKg, totalImporte, sinChofer };
            })
            .sort((a, b) => a.ordenGrupo - b.ordenGrupo || a.titulo.localeCompare(b.titulo));
    }, [pedidosFiltrados, agruparPor, hoy, manana]);

    // Mantener siempre seleccionado un grupo válido (por defecto el primero, nunca todas las zonas apiladas)
    useEffect(() => {
        if (grupos.length === 0) {
            if (grupoActivo !== '') setGrupoActivo('');
            return;
        }
        if (grupoActivo === '__todos__') return;
        const existe = grupos.some((g) => g.clave === grupoActivo);
        if (!existe) {
            setGrupoActivo(grupos[0].clave);
        }
    }, [grupos, grupoActivo]);

    const gruposVisibles = useMemo(() => {
        if (grupos.length === 0) return [];
        if (grupoActivo === '__todos__') return grupos;
        const found = grupos.find((g) => g.clave === grupoActivo);
        return found ? [found] : [grupos[0]];
    }, [grupos, grupoActivo]);

    const selectedSet = useMemo(() => new Set(seleccionados), [seleccionados]);
    const pedidosSeleccionados = useMemo(
        () => remitos.filter((r) => selectedSet.has(r.id)),
        [remitos, selectedSet]
    );

    const toggleSelectId = (id) => {
        setSeleccionados((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const toggleSelectGrupo = (remitosGrupo) => {
        const idsGrupo = remitosGrupo.map((r) => r.id);
        const todosMarcados = idsGrupo.every((id) => selectedSet.has(id));
        if (todosMarcados) {
            setSeleccionados((prev) => prev.filter((id) => !idsGrupo.includes(id)));
        } else {
            setSeleccionados((prev) => Array.from(new Set([...prev, ...idsGrupo])));
        }
    };

    const handleQuickUpdate = async (remito, patch) => {
        setGuardandoId(remito.id);
        try {
            const { data } = await client.put(`/remitos/${remito.id}/programacion`, patch);
            if (onUpdated) onUpdated(data);
        } catch (err) {
            setAviso(err.response?.data?.error || 'No se pudo actualizar la programación.');
            setTimeout(() => setAviso(''), 4000);
        } finally {
            setGuardandoId(null);
        }
    };

    const handleAplicarLote = async (e) => {
        e.preventDefault();
        if (seleccionados.length === 0 || aplicandoLote) return;

        const payload = { remito_ids: seleccionados };
        if (loteFecha) payload.fecha_entrega_programada = loteFecha;
        if (loteFranja) payload.franja_horaria = loteFranja;
        if (loteZona) payload.zona_entrega = loteZona;
        if (loteRepartidor !== '') {
            payload.repartidor_asignado_id = loteRepartidor === '__none__' ? null : Number(loteRepartidor);
        }

        if (Object.keys(payload).length <= 1) {
            setAviso('Elegí al menos un campo (Chofer, Día, Franja o Zona) para aplicar.');
            setTimeout(() => setAviso(''), 4000);
            return;
        }

        setAplicandoLote(true);
        try {
            const { data } = await client.post('/remitos/programar-lote', payload);
            setAviso(`✅ Actualizados ${data.actualizados} pedido(s).`);
            setTimeout(() => setAviso(''), 4000);
            setSeleccionados([]);
            if (onUpdated) onUpdated(null);
        } catch (err) {
            setAviso(err.response?.data?.error || 'Error aplicando programación en lote.');
            setTimeout(() => setAviso(''), 4500);
        } finally {
            setAplicandoLote(false);
        }
    };

    const hayFiltros = Boolean(busqueda.trim() || filtroDia !== 'todos' || soloSinChofer);

    return (
        <div className="stack gap-md">
            {/* BARRA COMPACTA DE AGRUPAMIENTO Y FILTROS */}
            <div className="card card-pad" style={{ padding: '12px 14px', background: 'var(--color-surface)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="text-xs muted" style={{ fontWeight: 800, textTransform: 'uppercase' }}>Ver por:</span>
                        {[
                            { id: 'zona', label: '📍 Zona' },
                            { id: 'repartidor', label: '🚚 Chofer' },
                            { id: 'dia', label: '📅 Día' }
                        ].map((opt) => (
                            <button
                                key={opt.id}
                                type="button"
                                className={`btn btn-sm ${agruparPor === opt.id ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => {
                                    setAgruparPor(opt.id);
                                    setGrupoActivo('');
                                }}
                                style={{ fontWeight: 700 }}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
                        <input
                            type="text"
                            placeholder="🔍 Buscar cliente, remito o dirección…"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            style={{ padding: '5px 10px', fontSize: 12.5, minWidth: 200, maxWidth: 260, flex: 1 }}
                        />
                        {[
                            { id: 'todos', label: 'Todos' },
                            { id: 'hoy', label: 'Hoy' },
                            { id: 'manana', label: 'Mañana' },
                            { id: 'sin_fecha', label: 'Sin día' }
                        ].map((d) => (
                            <button
                                key={d.id}
                                type="button"
                                className={`btn btn-sm ${filtroDia === d.id ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setFiltroDia(d.id)}
                                style={{ padding: '4px 9px', fontSize: 12, fontWeight: 700 }}
                            >
                                {d.label}
                            </button>
                        ))}
                        <button
                            type="button"
                            className={`btn btn-sm ${soloSinChofer ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setSoloSinChofer((prev) => !prev)}
                            style={{ padding: '4px 9px', fontSize: 12, fontWeight: 700 }}
                        >
                            🟡 Sin chofer
                        </button>
                        {hayFiltros && (
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => { setBusqueda(''); setFiltroDia('todos'); setSoloSinChofer(false); }}
                                style={{ color: 'var(--color-danger)', fontWeight: 700, padding: '4px 8px', fontSize: 12 }}
                            >
                                ✕ Limpiar
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {aviso && (
                <div className="alert-banner" style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E3A8A', fontWeight: 700 }}>
                    {aviso}
                </div>
            )}

            {/* TARJETAS DE ZONA / CHOFER / DÍA LADO A LADO */}
            {grupos.length > 0 && (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
                    gap: 8
                }}>
                    {grupos.map((g) => {
                        const activa = grupoActivo === g.clave;
                        return (
                            <button
                                key={g.clave}
                                type="button"
                                onClick={() => setGrupoActivo(g.clave)}
                                style={{
                                    textAlign: 'left',
                                    padding: '11px 12px',
                                    borderRadius: 10,
                                    cursor: 'pointer',
                                    border: activa ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                                    background: activa ? 'var(--color-primary-tint)' : 'var(--color-surface)',
                                    boxShadow: activa ? '0 3px 10px rgba(0,0,0,0.08)' : 'none',
                                    transition: 'all 0.12s ease',
                                    color: 'var(--color-text)'
                                }}
                            >
                                <div style={{ fontWeight: 800, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {g.titulo}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                                    <span className="mono" style={{ fontSize: 22, fontWeight: 900, lineHeight: 1 }}>
                                        {g.remitos.length}
                                    </span>
                                    <span className="text-xs muted">
                                        ped. · {g.totalBultos} bultos
                                    </span>
                                </div>
                                <div className="text-xs" style={{ marginTop: 4, fontWeight: 700, color: g.sinChofer > 0 ? '#B45309' : '#047857' }}>
                                    {g.sinChofer > 0 ? `🟡 ${g.sinChofer} sin chofer` : '✅ Todo asignado'}
                                </div>
                            </button>
                        );
                    })}

                    <button
                        type="button"
                        onClick={() => setGrupoActivo('__todos__')}
                        style={{
                            textAlign: 'left',
                            padding: '11px 12px',
                            borderRadius: 10,
                            cursor: 'pointer',
                            border: grupoActivo === '__todos__' ? '2px solid var(--color-primary)' : '1px dashed var(--color-border-strong)',
                            background: grupoActivo === '__todos__' ? 'var(--color-primary-tint)' : 'var(--color-surface-sunken)',
                            color: 'var(--color-text)'
                        }}
                    >
                        <div style={{ fontWeight: 800, fontSize: 13.5 }}>📋 Ver todos</div>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                            <span className="mono" style={{ fontSize: 22, fontWeight: 900, lineHeight: 1 }}>
                                {pedidosFiltrados.length}
                            </span>
                            <span className="text-xs muted">en {grupos.length} grupos</span>
                        </div>
                        <div className="text-xs muted" style={{ marginTop: 4, fontWeight: 600 }}>
                            Vista acordeón
                        </div>
                    </button>
                </div>
            )}

            {/* BARRA FLOTANTE CUANDO HAY SELECCIÓN */}
            {seleccionados.length > 0 && (
                <form
                    onSubmit={handleAplicarLote}
                    style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        background: '#FFFBEB',
                        border: '2px solid #F59E0B',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10
                    }}
                >
                    <div className="spread" style={{ flexWrap: 'wrap', gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: '#92400E' }}>
                            ⚡ {seleccionados.length} pedido(s) seleccionado(s)
                        </span>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {onArmarTramos && (
                                <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => onArmarTramos(pedidosSeleccionados, `Selección (${seleccionados.length})`)}
                                    style={{ background: '#1A73E8', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                >
                                    🗺️ Armar Tramo ({seleccionados.length})
                                </button>
                            )}
                            {onEnviarConductor && (
                                <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => onEnviarConductor(pedidosSeleccionados, `Selección (${seleccionados.length})`)}
                                    style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                >
                                    📲 Enviar al Conductor ({seleccionados.length})
                                </button>
                            )}
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSeleccionados([])}>
                                Limpiar
                            </button>
                        </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 6, alignItems: 'end' }}>
                        <select value={loteRepartidor} onChange={(e) => setLoteRepartidor(e.target.value)} style={{ padding: '5px 7px', fontSize: 12 }}>
                            <option value="">Chofer (no cambiar)</option>
                            <option value="__none__">Sin asignar</option>
                            {usuariosEquipo.map((u) => (
                                <option key={u.id} value={u.id}>{u.nombre}</option>
                            ))}
                        </select>
                        <input type="date" value={loteFecha} onChange={(e) => setLoteFecha(e.target.value)} style={{ padding: '5px 7px', fontSize: 12 }} />
                        <select value={loteFranja} onChange={(e) => setLoteFranja(e.target.value)} style={{ padding: '5px 7px', fontSize: 12 }}>
                            <option value="">Franja (no cambiar)</option>
                            {FRANJAS_HORARIAS.map((f) => (
                                <option key={f.value} value={f.value}>{f.label}</option>
                            ))}
                        </select>
                        <select value={loteZona} onChange={(e) => setLoteZona(e.target.value)} style={{ padding: '5px 7px', fontSize: 12 }}>
                            <option value="">Zona (no cambiar)</option>
                            {ZONAS_MACRO.map((z) => (
                                <option key={z} value={z}>{z}</option>
                            ))}
                        </select>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={aplicandoLote} style={{ fontWeight: 800, justifyContent: 'center' }}>
                            {aplicandoLote ? 'Guardando…' : '✅ Aplicar lote'}
                        </button>
                    </div>
                </form>
            )}

            {/* CONTENIDO DE LA ZONA / GRUPO SELECCIONADO */}
            {gruposVisibles.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: 36 }}>
                    <div style={{ fontSize: 34, marginBottom: 6 }}>🗂️</div>
                    <p style={{ fontWeight: 700, marginBottom: 4 }}>No hay pedidos con esos filtros</p>
                    <p className="muted text-sm">Probá limpiando la búsqueda o cambiando el filtro de día.</p>
                </div>
            ) : (
                <div className="stack gap-sm">
                    {gruposVisibles.map((g, gIdx) => {
                        const todosMarcados = g.remitos.every((r) => selectedSet.has(r.id));
                        const esVistaTodos = grupoActivo === '__todos__';
                        const expandido = !esVistaTodos || (acordeonAbierto[g.clave] ?? gIdx === 0);

                        return (
                            <div key={g.clave} className="card" style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                                {/* CABECERA ENFOCADA DEL GRUPO */}
                                <div style={{
                                    padding: '12px 16px',
                                    background: 'var(--color-surface-sunken)',
                                    borderBottom: expandido ? '1px solid var(--color-border)' : 'none',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 10
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                        <input
                                            type="checkbox"
                                            checked={todosMarcados}
                                            onChange={() => toggleSelectGrupo(g.remitos)}
                                            title="Seleccionar todos los pedidos de este grupo"
                                            style={{ width: 17, height: 17, cursor: 'pointer' }}
                                        />
                                        <div
                                            onClick={() => esVistaTodos && setAcordeonAbierto((prev) => ({ ...prev, [g.clave]: !expandido }))}
                                            style={{ cursor: esVistaTodos ? 'pointer' : 'default' }}
                                        >
                                            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                                                {esVistaTodos ? `${expandido ? '▾' : '▸'} ` : ''}{g.titulo}
                                            </div>
                                            <div className="text-xs muted">
                                                <strong>{g.remitos.length}</strong> pedido(s) · <strong>{g.totalBultos}</strong> bulto(s) · <strong>{g.totalKg} kg</strong> · <strong className="mono">{fmtMoney(g.totalImporte)}</strong>
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                        {onArmarTramos && (
                                            <button
                                                type="button"
                                                className="btn btn-sm"
                                                onClick={() => onArmarTramos(g.remitos, g.titulo.replace(/^[^\w]+/, '').trim() || g.titulo)}
                                                style={{ background: '#1A73E8', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                            >
                                                🗺️ Armar Tramos de Mapa
                                            </button>
                                        )}
                                        {onEnviarConductor && (
                                            <button
                                                type="button"
                                                className="btn btn-sm"
                                                onClick={() => onEnviarConductor(g.remitos, g.titulo.replace(/^[^\w]+/, '').trim() || g.titulo)}
                                                style={{ background: '#16A34A', color: '#FFFFFF', border: 'none', fontWeight: 700 }}
                                            >
                                                📲 Enviar al Conductor
                                            </button>
                                        )}
                                        {onVerMaterialesGrupo && (
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => onVerMaterialesGrupo(g.remitos, g.titulo)}
                                                style={{ fontWeight: 700 }}
                                            >
                                                📦 Materiales
                                            </button>
                                        )}
                                    </div>
                                </div>

                                {/* FILAS LIMPIAS (2 LÍNEAS + 3 CONTROLES RÁPIDOS) */}
                                {expandido && (
                                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                                        {g.remitos.map((r, idx) => {
                                            const isChecked = selectedSet.has(r.id);
                                            const isProgramando = programandoId === r.id;
                                            const dirMostrar = r.direccion_entrega || r.cliente_direccion || 'Sin dirección';
                                            const locExtraida = extraerLocalidadDeDireccion(dirMostrar, r.cliente_localidad);
                                            const fechaVal = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
                                            const horarioVal = horariosDraft[r.id] !== undefined ? horariosDraft[r.id] : (r.horario_entrega || '');
                                            const est = ESTADO_BADGE[r.estado] || { label: r.estado, bg: '#F1F5F9', color: '#334155' };
                                            const pagado = Boolean(r.pago_validado) || r.estado_pago === 'pagado';

                                            return (
                                                <div
                                                    key={r.id}
                                                    style={{
                                                        padding: '10px 14px',
                                                        borderTop: idx > 0 ? '1px solid var(--color-border)' : 'none',
                                                        background: isChecked ? 'var(--color-primary-tint)' : 'var(--color-surface)'
                                                    }}
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                                                        {/* INFO PRINCIPAL EN 2 LÍNEAS */}
                                                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 260 }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={isChecked}
                                                                onChange={() => toggleSelectId(r.id)}
                                                                style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 3 }}
                                                            />
                                                            <div style={{ minWidth: 0, flex: 1 }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => onVerRemito && onVerRemito(r)}
                                                                        style={{
                                                                            background: 'none',
                                                                            border: 'none',
                                                                            padding: 0,
                                                                            cursor: onVerRemito ? 'pointer' : 'default',
                                                                            color: 'var(--color-primary-dark)',
                                                                            fontWeight: 900,
                                                                            fontSize: 13
                                                                        }}
                                                                        className="mono"
                                                                        title="Ver detalle del remito"
                                                                    >
                                                                        {r.numero}
                                                                    </button>
                                                                    <strong style={{ fontSize: 14 }}>{r.cliente_nombre}</strong>
                                                                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: est.bg, color: est.color }}>
                                                                        {est.label}
                                                                    </span>
                                                                    <span style={{
                                                                        fontSize: 10.5,
                                                                        fontWeight: 700,
                                                                        padding: '1px 6px',
                                                                        borderRadius: 999,
                                                                        background: pagado ? '#ECFDF5' : '#FFFBEB',
                                                                        color: pagado ? '#047857' : '#B45309'
                                                                    }}>
                                                                        {pagado ? '✅ Pagado' : '⏳ Pend. pago'}
                                                                    </span>
                                                                    <span className="text-xs muted">
                                                                        📦 {Math.max(1, Number(r.bultos) || 1)} · {Number(r.peso_kg || 0)} kg · <strong className="mono">{fmtMoney(r.total)}</strong>
                                                                    </span>
                                                                </div>

                                                                <div className="text-xs muted" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 3 }}>
                                                                    <span>📍 {dirMostrar}{locExtraida ? ` · ${locExtraida}` : ''}</span>
                                                                    <span style={{ fontWeight: 600, color: fechaVal ? '#1D4ED8' : 'var(--color-text-muted)' }}>
                                                                        📅 {fechaVal ? formatearFecha(fechaVal) : 'Sin día'}
                                                                    </span>
                                                                    {(r.horario_entrega || r.franja_horaria) && (
                                                                        <span style={{ fontWeight: 600, color: '#92400E' }}>
                                                                            ⏰ {r.horario_entrega || getFranjaInfo(r.franja_horaria).corto}
                                                                        </span>
                                                                    )}
                                                                    {r.ruta_nombre && (
                                                                        <span style={{ fontWeight: 700, color: '#1D4ED8' }}>
                                                                            🧭 {r.ruta_nombre}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* 3 ACCIONES LIMPIAS */}
                                                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', flexShrink: 0 }}>
                                                            <select
                                                                value={r.repartidor_asignado_id ?? ''}
                                                                disabled={guardandoId === r.id}
                                                                onChange={(e) => handleQuickUpdate(r, {
                                                                    repartidor_asignado_id: e.target.value === '' ? null : Number(e.target.value)
                                                                })}
                                                                title="Asignar chofer en 1 clic"
                                                                style={{ padding: '5px 8px', fontSize: 12, fontWeight: 600, maxWidth: 155 }}
                                                            >
                                                                <option value="">🟡 Sin chofer</option>
                                                                {usuariosEquipo.map((u) => (
                                                                    <option key={u.id} value={u.id}>🚚 {u.nombre}</option>
                                                                ))}
                                                            </select>

                                                            <button
                                                                type="button"
                                                                className={`btn btn-sm ${isProgramando ? 'btn-primary' : 'btn-secondary'}`}
                                                                onClick={() => setProgramandoId(isProgramando ? null : r.id)}
                                                                style={{ fontWeight: 600, padding: '5px 9px', fontSize: 12 }}
                                                                title="Configurar día, franja, horario o zona"
                                                            >
                                                                📅 {isProgramando ? 'Cerrar' : 'Programar'}
                                                            </button>

                                                            {onEnviarConductor && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-sm"
                                                                    onClick={() => onEnviarConductor(
                                                                        [r],
                                                                        `${r.numero} · ${r.cliente_nombre}`,
                                                                        r.repartidor_asignado_id ? String(r.repartidor_asignado_id) : ''
                                                                    )}
                                                                    style={{
                                                                        background: '#ECFDF5',
                                                                        color: '#047857',
                                                                        border: '1px solid #A7F3D0',
                                                                        fontWeight: 700,
                                                                        padding: '5px 9px',
                                                                        fontSize: 12
                                                                    }}
                                                                    title="Enviar detalle completo de este pedido al conductor por WhatsApp"
                                                                >
                                                                    📲 Al chofer
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* MINI-PANEL DESPLEGABLE SOLO AL TOCAR "PROGRAMAR" */}
                                                    {isProgramando && (
                                                        <div style={{
                                                            marginTop: 10,
                                                            marginLeft: 26,
                                                            padding: '10px 12px',
                                                            borderRadius: 8,
                                                            background: 'var(--color-surface-sunken)',
                                                            border: '1px solid var(--color-border)',
                                                            display: 'grid',
                                                            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                                                            gap: 8
                                                        }}>
                                                            <div className="field">
                                                                <label>Día de entrega</label>
                                                                <input
                                                                    type="date"
                                                                    value={fechaVal}
                                                                    disabled={guardandoId === r.id}
                                                                    onChange={(e) => handleQuickUpdate(r, { fecha_entrega_programada: e.target.value || null })}
                                                                />
                                                            </div>
                                                            <div className="field">
                                                                <label>Franja horaria</label>
                                                                <select
                                                                    value={r.franja_horaria || ''}
                                                                    disabled={guardandoId === r.id}
                                                                    onChange={(e) => handleQuickUpdate(r, { franja_horaria: e.target.value || null })}
                                                                >
                                                                    <option value="">Sin franja</option>
                                                                    {FRANJAS_HORARIAS.map((f) => (
                                                                        <option key={f.value} value={f.value}>{f.label}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            <div className="field">
                                                                <label>Hora puntual</label>
                                                                <input
                                                                    type="text"
                                                                    value={horarioVal}
                                                                    disabled={guardandoId === r.id}
                                                                    placeholder="Ej: 10:30"
                                                                    onChange={(e) => setHorariosDraft((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                                                    onBlur={() => {
                                                                        if (horariosDraft[r.id] !== undefined && horariosDraft[r.id] !== (r.horario_entrega || '')) {
                                                                            handleQuickUpdate(r, { horario_entrega: horariosDraft[r.id] || null });
                                                                        }
                                                                    }}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                            e.preventDefault();
                                                                            e.currentTarget.blur();
                                                                        }
                                                                    }}
                                                                />
                                                            </div>
                                                            <div className="field">
                                                                <label>Zona logística</label>
                                                                <select
                                                                    value={r.zona_entrega || ''}
                                                                    disabled={guardandoId === r.id}
                                                                    onChange={(e) => handleQuickUpdate(r, { zona_entrega: e.target.value || null })}
                                                                >
                                                                    <option value="">Auto ({clasificarMacroZona({ ...r, zona_entrega: '' })})</option>
                                                                    {ZONAS_MACRO.map((z) => (
                                                                        <option key={z} value={z}>{z}</option>
                                                                    ))}
                                                                </select>
                                                            </div>
                                                            {rutasPredeterminadas.length > 0 && (
                                                                <div className="field">
                                                                    <label>Ruta fija</label>
                                                                    <select
                                                                        value={r.ruta_predeterminada_id ?? ''}
                                                                        disabled={guardandoId === r.id}
                                                                        onChange={(e) => handleQuickUpdate(r, {
                                                                            ruta_predeterminada_id: e.target.value === '' ? null : Number(e.target.value)
                                                                        })}
                                                                    >
                                                                        <option value="">Sin ruta</option>
                                                                        {rutasPredeterminadas.map((rp) => (
                                                                            <option key={rp.id} value={rp.id}>{rp.nombre}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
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
