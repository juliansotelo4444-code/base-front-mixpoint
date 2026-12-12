import { useState, useMemo } from 'react';
import client from '../api/client';
import { getFechaHoyLocal, formatearFecha } from '../utils/fechas';
import {
    ZONAS_MACRO,
    FRANJAS_HORARIAS,
    getFranjaInfo,
    clasificarMacroZona,
    extraerLocalidadDeDireccion,
    buildGoogleMapsTramos
} from '../utils/geocoding';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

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
    onVerMaterialesGrupo
}) {
    const [agruparPor, setAgruparPor] = useState('zona'); // 'zona' | 'dia' | 'horario' | 'repartidor'
    const [filtroDia, setFiltroDia] = useState('todos'); // 'todos' | 'hoy' | 'manana' | 'sin_fecha' | 'especifico'
    const [fechaEspecifica, setFechaEspecifica] = useState(getFechaHoyLocal());
    const [filtroZona, setFiltroZona] = useState('todas');
    const [filtroFranja, setFiltroFranja] = useState('todas');
    const [seleccionados, setSeleccionados] = useState([]);
    const [guardandoId, setGuardandoId] = useState(null);
    const [aplicandoLote, setAplicandoLote] = useState(false);
    const [aviso, setAviso] = useState('');

    // Formulario de edición en lote
    const [loteFecha, setLoteFecha] = useState('');
    const [loteFranja, setLoteFranja] = useState('');
    const [loteHorario, setLoteHorario] = useState('');
    const [loteZona, setLoteZona] = useState('');
    const [loteRepartidor, setLoteRepartidor] = useState('');
    const [loteRutaId, setLoteRutaId] = useState('');

    // Borradores locales de horario exacto por fila para no disparar PUT en cada tecla
    const [horariosDraft, setHorariosDraft] = useState({});

    const hoy = getFechaHoyLocal();
    const manana = getFechaMananaLocal();

    const pedidosFiltrados = useMemo(() => {
        return remitos.filter((r) => {
            const fechaProg = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
            if (filtroDia === 'hoy' && fechaProg !== hoy) return false;
            if (filtroDia === 'manana' && fechaProg !== manana) return false;
            if (filtroDia === 'sin_fecha' && Boolean(fechaProg)) return false;
            if (filtroDia === 'especifico' && fechaProg !== fechaEspecifica) return false;

            const zonaReal = clasificarMacroZona(r);
            if (filtroZona !== 'todas' && zonaReal !== filtroZona) return false;

            const franjaReal = r.franja_horaria || 'sin_franja';
            if (filtroFranja !== 'todas' && franjaReal !== filtroFranja) return false;

            return true;
        });
    }, [remitos, filtroDia, fechaEspecifica, filtroZona, filtroFranja, hoy, manana]);

    const grupos = useMemo(() => {
        const map = new Map();

        for (const r of pedidosFiltrados) {
            let clave = '';
            let titulo = '';
            let subtitulo = '';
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
                    titulo = '📅 Sin día programado';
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
            } else if (agruparPor === 'horario') {
                const franjaVal = r.franja_horaria || 'sin_franja';
                const info = getFranjaInfo(r.franja_horaria);
                clave = franjaVal;
                titulo = info.label;
                const ordenFranjas = ['manana', 'mediodia', 'tarde', 'todo_el_dia', 'sin_franja'];
                ordenGrupo = ordenFranjas.indexOf(franjaVal);
                if (ordenGrupo < 0) ordenGrupo = 99;
            } else {
                clave = r.repartidor_asignado_id ? String(r.repartidor_asignado_id) : 'sin_asignar';
                titulo = r.repartidor_nombre ? `🚚 ${r.repartidor_nombre}` : '🟡 Sin repartidor asignado';
                ordenGrupo = r.repartidor_asignado_id ? 10 : 999;
            }

            if (!map.has(clave)) {
                map.set(clave, { clave, titulo, subtitulo, ordenGrupo, remitos: [] });
            }
            map.get(clave).remitos.push(r);
        }

        return Array.from(map.values())
            .map((g) => {
                const totalBultos = g.remitos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
                const totalKg = Math.round(g.remitos.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
                const totalImporte = g.remitos.reduce((acc, r) => acc + (Number(r.total) || 0), 0);
                const tramosMaps = buildGoogleMapsTramos(g.remitos);
                return { ...g, totalBultos, totalKg, totalImporte, tramosMaps };
            })
            .sort((a, b) => a.ordenGrupo - b.ordenGrupo || a.titulo.localeCompare(b.titulo));
    }, [pedidosFiltrados, agruparPor, hoy, manana]);

    const selectedSet = useMemo(() => new Set(seleccionados), [seleccionados]);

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
        if (loteHorario.trim()) payload.horario_entrega = loteHorario.trim();
        if (loteZona) payload.zona_entrega = loteZona;
        if (loteRepartidor !== '') {
            payload.repartidor_asignado_id = loteRepartidor === '__none__' ? null : Number(loteRepartidor);
        }
        if (loteRutaId !== '') {
            payload.ruta_predeterminada_id = loteRutaId === '__none__' ? null : Number(loteRutaId);
        }

        if (Object.keys(payload).length <= 1) {
            setAviso('Elegí al menos un campo (Día, Franja, Horario, Zona, Repartidor o Ruta) para aplicar.');
            setTimeout(() => setAviso(''), 4000);
            return;
        }

        setAplicandoLote(true);
        try {
            const { data } = await client.post('/remitos/programar-lote', payload);
            setAviso(`✅ Programación aplicada a ${data.actualizados} pedido(s).`);
            setTimeout(() => setAviso(''), 4500);
            setSeleccionados([]);
            if (onUpdated) onUpdated(null);
        } catch (err) {
            setAviso(err.response?.data?.error || 'Error aplicando programación en lote.');
            setTimeout(() => setAviso(''), 4500);
        } finally {
            setAplicandoLote(false);
        }
    };

    return (
        <div className="stack gap-md">
            {/* CONTROLES DE AGRUPAMIENTO Y FILTROS */}
            <div className="card card-pad" style={{ background: 'var(--color-surface)' }}>
                <div className="stack gap-sm">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                                Agrupar por:
                            </span>
                            {[
                                { id: 'zona', label: '📍 Zona' },
                                { id: 'dia', label: '📅 Día' },
                                { id: 'horario', label: '⏰ Franja Horaria' },
                                { id: 'repartidor', label: '🚚 Repartidor' }
                            ].map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    className={`btn btn-sm ${agruparPor === opt.id ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setAgruparPor(opt.id)}
                                    style={{ fontWeight: 700 }}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--color-text-muted)' }}>
                            {pedidosFiltrados.length} pedido(s) en {grupos.length} grupo(s)
                        </div>
                    </div>

                    {/* FILTROS POR DÍA, ZONA Y FRANJA */}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingTop: 6, borderTop: '1px solid var(--color-border)' }}>
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                            {[
                                { id: 'todos', label: 'Todos' },
                                { id: 'hoy', label: 'Hoy' },
                                { id: 'manana', label: 'Mañana' },
                                { id: 'sin_fecha', label: 'Sin fecha' },
                                { id: 'especifico', label: 'Elegir día' }
                            ].map((dOpt) => (
                                <button
                                    key={dOpt.id}
                                    type="button"
                                    className={`btn btn-xs ${filtroDia === dOpt.id ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setFiltroDia(dOpt.id)}
                                    style={{ fontWeight: 700 }}
                                >
                                    {dOpt.label}
                                </button>
                            ))}
                            {filtroDia === 'especifico' && (
                                <input
                                    type="date"
                                    value={fechaEspecifica}
                                    onChange={(e) => setFechaEspecifica(e.target.value)}
                                    style={{ padding: '4px 8px', fontSize: 12, borderRadius: 6, border: '1px solid var(--color-border-strong)' }}
                                />
                            )}
                        </div>

                        <select
                            value={filtroZona}
                            onChange={(e) => setFiltroZona(e.target.value)}
                            style={{ padding: '5px 8px', fontSize: 12, fontWeight: 600, borderRadius: 6, border: '1px solid var(--color-border-strong)', background: '#FFFFFF' }}
                        >
                            <option value="todas">Todas las zonas</option>
                            {ZONAS_MACRO.map((z) => (
                                <option key={z} value={z}>{z}</option>
                            ))}
                        </select>

                        <select
                            value={filtroFranja}
                            onChange={(e) => setFiltroFranja(e.target.value)}
                            style={{ padding: '5px 8px', fontSize: 12, fontWeight: 600, borderRadius: 6, border: '1px solid var(--color-border-strong)', background: '#FFFFFF' }}
                        >
                            <option value="todas">Todas las franjas</option>
                            {FRANJAS_HORARIAS.map((f) => (
                                <option key={f.value} value={f.value}>{f.label}</option>
                            ))}
                            <option value="sin_franja">Sin franja horaria</option>
                        </select>
                    </div>
                </div>
            </div>

            {aviso && (
                <div style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    color: '#1E3A8A',
                    fontSize: 13,
                    fontWeight: 700
                }}>
                    {aviso}
                </div>
            )}

            {/* BARRA DE ACCIONES EN LOTE CUANDO HAY PEDIDOS SELECCIONADOS */}
            {seleccionados.length > 0 && (
                <form
                    onSubmit={handleAplicarLote}
                    style={{
                        padding: 14,
                        borderRadius: 12,
                        background: '#FFFBEB',
                        border: '2px solid #F59E0B',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10
                    }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 800, color: '#92400E' }}>
                            ⚡ Programar {seleccionados.length} pedido(s) seleccionado(s) en lote:
                        </span>
                        <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={() => setSeleccionados([])}
                        >
                            Limpiar selección
                        </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Día de entrega</label>
                            <div style={{ display: 'flex', gap: 4 }}>
                                <input
                                    type="date"
                                    value={loteFecha}
                                    onChange={(e) => setLoteFecha(e.target.value)}
                                    style={{ flex: 1, padding: '5px 6px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <button type="button" className="btn btn-xs btn-secondary" onClick={() => setLoteFecha(hoy)}>Hoy</button>
                            </div>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Franja Horaria</label>
                            <select
                                value={loteFranja}
                                onChange={(e) => setLoteFranja(e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                            >
                                <option value="">No cambiar</option>
                                {FRANJAS_HORARIAS.map((f) => (
                                    <option key={f.value} value={f.value}>{f.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Horario puntual</label>
                            <input
                                type="text"
                                value={loteHorario}
                                onChange={(e) => setLoteHorario(e.target.value)}
                                placeholder="Ej: 10:00 a 12:00"
                                style={{ width: '100%', padding: '5px 8px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', boxSizing: 'border-box' }}
                            />
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Zona</label>
                            <select
                                value={loteZona}
                                onChange={(e) => setLoteZona(e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                            >
                                <option value="">No cambiar</option>
                                {ZONAS_MACRO.map((z) => (
                                    <option key={z} value={z}>{z}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Repartidor</label>
                            <select
                                value={loteRepartidor}
                                onChange={(e) => setLoteRepartidor(e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                            >
                                <option value="">No cambiar</option>
                                <option value="__none__">Sin asignar</option>
                                {usuariosEquipo.map((u) => (
                                    <option key={u.id} value={u.id}>{u.nombre}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#78350F', marginBottom: 3 }}>Ruta Predeterminada</label>
                            <select
                                value={loteRutaId}
                                onChange={(e) => setLoteRutaId(e.target.value)}
                                style={{ width: '100%', padding: '5px 6px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                            >
                                <option value="">No cambiar</option>
                                <option value="__none__">Quitar ruta</option>
                                {rutasPredeterminadas.map((rp) => (
                                    <option key={rp.id} value={rp.id}>{rp.nombre}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                            type="submit"
                            className="btn btn-primary btn-sm"
                            disabled={aplicandoLote}
                            style={{ fontWeight: 800 }}
                        >
                            {aplicandoLote ? '⏳ Guardando...' : `✅ Aplicar a ${seleccionados.length} seleccionado(s)`}
                        </button>
                    </div>
                </form>
            )}

            {/* GRUPOS DE PEDIDOS */}
            {grupos.length === 0 ? (
                <div className="card card-pad" style={{ textAlign: 'center', padding: 36 }}>
                    <div style={{ fontSize: 36, marginBottom: 8 }}>🗂️</div>
                    <p style={{ fontWeight: 700, marginBottom: 4 }}>No hay pedidos activos con esos filtros</p>
                    <p className="muted text-sm" style={{ margin: 0 }}>
                        Cambiá los filtros de día, zona o franja arriba para organizar otros pedidos.
                    </p>
                </div>
            ) : (
                <div className="stack gap-md">
                    {grupos.map((g) => {
                        const todosMarcados = g.remitos.every((r) => selectedSet.has(r.id));
                        return (
                            <div key={g.clave} className="card" style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                                {/* CABECERA DEL GRUPO */}
                                <div style={{
                                    padding: '12px 16px',
                                    background: '#F8FAFC',
                                    borderBottom: '1px solid var(--color-border)',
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
                                            title="Seleccionar todo el grupo"
                                            style={{ width: 17, height: 17, cursor: 'pointer' }}
                                        />
                                        <div>
                                            <div style={{ fontSize: 16, fontWeight: 800, color: '#1A382B' }}>{g.titulo}</div>
                                            <div className="text-xs muted">
                                                <strong>{g.remitos.length}</strong> pedido(s) · <strong>{g.totalBultos}</strong> bulto(s) · <strong>{g.totalKg} kg</strong> · <strong className="mono">{fmtMoney(g.totalImporte)}</strong>
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                        {onVerMaterialesGrupo && (
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-xs"
                                                onClick={() => onVerMaterialesGrupo(g.remitos, g.titulo)}
                                                style={{ fontWeight: 700 }}
                                            >
                                                📦 Ver materiales
                                            </button>
                                        )}
                                        {g.tramosMaps.map((tr) => (
                                            <a
                                                key={tr.tramo}
                                                href={tr.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="btn btn-xs"
                                                style={{
                                                    background: '#1A73E8',
                                                    color: '#FFFFFF',
                                                    border: 'none',
                                                    fontWeight: 700,
                                                    textDecoration: 'none'
                                                }}
                                            >
                                                🧭 {g.tramosMaps.length > 1 ? `Maps Tramo ${tr.tramo} (${tr.desde}–${tr.hasta})` : `Google Maps (${tr.cantidad})`}
                                            </a>
                                        ))}
                                    </div>
                                </div>

                                {/* FILAS DE PEDIDOS DEL GRUPO */}
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    {g.remitos.map((r, idx) => {
                                        const isChecked = selectedSet.has(r.id);
                                        const dirMostrar = r.direccion_entrega || r.cliente_direccion || 'Sin dirección';
                                        const locExtraida = extraerLocalidadDeDireccion(dirMostrar, r.cliente_localidad);
                                        const fechaVal = r.fecha_entrega_programada ? String(r.fecha_entrega_programada).slice(0, 10) : '';
                                        const horarioVal = horariosDraft[r.id] !== undefined ? horariosDraft[r.id] : (r.horario_entrega || '');

                                        return (
                                            <div
                                                key={r.id}
                                                style={{
                                                    padding: '12px 16px',
                                                    borderTop: idx > 0 ? '1px solid #E2E8F0' : 'none',
                                                    background: isChecked ? '#FEFCE8' : '#FFFFFF',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 8
                                                }}
                                            >
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={isChecked}
                                                            onChange={() => toggleSelectId(r.id)}
                                                            style={{ width: 16, height: 16, cursor: 'pointer' }}
                                                        />
                                                        <span className="mono" style={{ fontWeight: 900, color: '#1A382B', fontSize: 13.5 }}>{r.numero}</span>
                                                        <span style={{ fontWeight: 800, fontSize: 14 }}>{r.cliente_nombre}</span>
                                                        {r.ruta_nombre && (
                                                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
                                                                🧭 {r.ruta_nombre}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-xs muted">
                                                        📦 {r.bultos || 1} bulto(s) · {Number(r.peso_kg || 0)} kg · <strong className="mono">{fmtMoney(r.total)}</strong>
                                                    </div>
                                                </div>

                                                <div className="text-xs muted" style={{ paddingLeft: 24 }}>
                                                    📍 {dirMostrar}{locExtraida ? ` · ${locExtraida}` : ''}
                                                </div>

                                                {/* CONTROLES INLINE DE PROGRAMACIÓN */}
                                                <div style={{
                                                    paddingLeft: 24,
                                                    display: 'grid',
                                                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                                                    gap: 6
                                                }}>
                                                    <input
                                                        type="date"
                                                        value={fechaVal}
                                                        disabled={guardandoId === r.id}
                                                        onChange={(e) => handleQuickUpdate(r, { fecha_entrega_programada: e.target.value || null })}
                                                        title="Día programado"
                                                        style={{ padding: '4px 6px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                                    />
                                                    <select
                                                        value={r.franja_horaria || ''}
                                                        disabled={guardandoId === r.id}
                                                        onChange={(e) => handleQuickUpdate(r, { franja_horaria: e.target.value || null })}
                                                        title="Franja horaria"
                                                        style={{ padding: '4px 6px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                                                    >
                                                        <option value="">Sin franja</option>
                                                        {FRANJAS_HORARIAS.map((f) => (
                                                            <option key={f.value} value={f.value}>{f.label}</option>
                                                        ))}
                                                    </select>
                                                    <input
                                                        type="text"
                                                        value={horarioVal}
                                                        disabled={guardandoId === r.id}
                                                        placeholder="Hora (ej: 10:30)"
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
                                                        style={{ padding: '4px 7px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                                    />
                                                    <select
                                                        value={r.zona_entrega || ''}
                                                        disabled={guardandoId === r.id}
                                                        onChange={(e) => handleQuickUpdate(r, { zona_entrega: e.target.value || null })}
                                                        title="Zona logística"
                                                        style={{ padding: '4px 6px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                                                    >
                                                        <option value="">Auto ({clasificarMacroZona({ ...r, zona_entrega: '' })})</option>
                                                        {ZONAS_MACRO.map((z) => (
                                                            <option key={z} value={z}>{z}</option>
                                                        ))}
                                                    </select>
                                                    <select
                                                        value={r.repartidor_asignado_id ?? ''}
                                                        disabled={guardandoId === r.id}
                                                        onChange={(e) => handleQuickUpdate(r, { repartidor_asignado_id: e.target.value === '' ? null : Number(e.target.value) })}
                                                        title="Repartidor"
                                                        style={{ padding: '4px 6px', fontSize: 11.5, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                                                    >
                                                        <option value="">Sin repartidor</option>
                                                        {usuariosEquipo.map((u) => (
                                                            <option key={u.id} value={u.id}>{u.nombre}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
