import { useState, useMemo } from 'react';
import client from '../api/client';
import Modal from './Modal';
import GuiaRapidaBox from './GuiaRapidaBox';
import { getFechaHoyLocal } from '../utils/fechas';
import {
    DEPOSITO_MIXPOINT,
    ZONAS_MACRO,
    FRANJAS_HORARIAS,
    DIAS_SEMANA,
    getFranjaInfo,
    clasificarMacroZona,
    extraerLocalidadDeDireccion,
    buildGoogleMapsTramos
} from '../utils/geocoding';

function getDiaLabel(val) {
    return DIAS_SEMANA.find((d) => d.value === val)?.label || val || 'Todos los días';
}

function pedidoCoincideConRuta(r, ruta) {
    if (!r || !ruta) return false;
    if (Number(r.ruta_predeterminada_id) === Number(ruta.id)) return true;

    const zonaPedido = clasificarMacroZona(r);
    if (ruta.zona && zonaPedido === ruta.zona) return true;

    const locsRuta = Array.isArray(ruta.localidades) ? ruta.localidades : [];
    if (locsRuta.length === 0) return false;

    const dirFull = `${r.direccion_entrega || r.cliente_direccion || ''} ${r.cliente_localidad || ''} ${extraerLocalidadDeDireccion(r.direccion_entrega || r.cliente_direccion, r.cliente_localidad)}`.toLowerCase();
    return locsRuta.some((loc) => dirFull.includes(String(loc || '').toLowerCase().trim()));
}

const EMPTY_FORM = {
    nombre: '',
    zona: 'Zona Oeste',
    localidadesTexto: '',
    dia_semana: 'lunes_a_viernes',
    franja_horaria: 'manana',
    repartidor_default_id: '',
    link_google_maps: '',
    notas: '',
    paradas_fijas: []
};

export default function RutasPredeterminadasPanel({
    remitosActivos = [],
    usuariosEquipo = [],
    rutas = [],
    onRutasChange,
    onOrdersChange,
    onVerMaterialesRuta
}) {
    const [modoPorRuta, setModoPorRuta] = useState({}); // { [id]: 'combinada' | 'fijas' }
    const [aplicandoId, setAplicandoId] = useState(null);
    const [eliminandoId, setEliminandoId] = useState(null);
    const [aviso, setAviso] = useState('');

    // Modal crear / editar ruta
    const [modalOpen, setModalOpen] = useState(false);
    const [editandoId, setEditandoId] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [guardando, setGuardando] = useState(false);
    const [errorModal, setErrorModal] = useState('');

    // Buscador de clientes para sumar paradas fijas
    const [clientes, setClientes] = useState([]);
    const [clienteFiltro, setClienteFiltro] = useState('');
    const [clientePickId, setClientePickId] = useState('');
    const [manualNombre, setManualNombre] = useState('');
    const [manualDir, setManualDir] = useState('');
    const [manualLoc, setManualLoc] = useState('');
    const [manualHorario, setManualHorario] = useState('');

    const abrirModalNueva = async () => {
        setEditandoId(null);
        setForm(EMPTY_FORM);
        setErrorModal('');
        setModalOpen(true);
        if (clientes.length === 0) {
            client.get('/clientes').then((r) => setClientes(Array.isArray(r.data) ? r.data : [])).catch(() => {});
        }
    };

    const abrirModalEditar = async (ruta) => {
        setEditandoId(ruta.id);
        setForm({
            nombre: ruta.nombre || '',
            zona: ruta.zona || 'Zona Oeste',
            localidadesTexto: Array.isArray(ruta.localidades) ? ruta.localidades.join(', ') : '',
            dia_semana: ruta.dia_semana || 'todos',
            franja_horaria: ruta.franja_horaria || 'todo_el_dia',
            repartidor_default_id: ruta.repartidor_default_id ? String(ruta.repartidor_default_id) : '',
            link_google_maps: ruta.link_google_maps || '',
            notas: ruta.notas || '',
            paradas_fijas: Array.isArray(ruta.paradas_fijas) ? ruta.paradas_fijas : []
        });
        setErrorModal('');
        setModalOpen(true);
        if (clientes.length === 0) {
            client.get('/clientes').then((r) => setClientes(Array.isArray(r.data) ? r.data : [])).catch(() => {});
        }
    };

    const clientesFiltrados = useMemo(() => {
        if (!clienteFiltro.trim()) return clientes.slice(0, 60);
        const q = clienteFiltro.toLowerCase();
        return clientes
            .filter((c) => String(c.razon_social || '').toLowerCase().includes(q) || String(c.localidad || '').toLowerCase().includes(q))
            .slice(0, 60);
    }, [clientes, clienteFiltro]);

    const handleAgregarParadaCliente = () => {
        const cli = clientes.find((c) => String(c.id) === String(clientePickId));
        if (!cli) return;
        setForm((prev) => ({
            ...prev,
            paradas_fijas: [
                ...prev.paradas_fijas,
                {
                    cliente_id: cli.id,
                    nombre: cli.razon_social,
                    direccion: cli.direccion || '',
                    localidad: cli.localidad || '',
                    horario: '',
                    lat: cli.lat ?? null,
                    lng: cli.lng ?? null
                }
            ]
        }));
        setClientePickId('');
    };

    const handleAgregarParadaManual = () => {
        if (!manualDir.trim() && !manualLoc.trim()) return;
        setForm((prev) => ({
            ...prev,
            paradas_fijas: [
                ...prev.paradas_fijas,
                {
                    cliente_id: null,
                    nombre: manualNombre.trim() || 'Parada fija',
                    direccion: manualDir.trim(),
                    localidad: manualLoc.trim(),
                    horario: manualHorario.trim(),
                    lat: null,
                    lng: null
                }
            ]
        }));
        setManualNombre('');
        setManualDir('');
        setManualLoc('');
        setManualHorario('');
    };

    const moverParada = (idx, dirDelta) => {
        setForm((prev) => {
            const arr = [...prev.paradas_fijas];
            const dest = idx + dirDelta;
            if (dest < 0 || dest >= arr.length) return prev;
            const [item] = arr.splice(idx, 1);
            arr.splice(dest, 0, item);
            return { ...prev, paradas_fijas: arr };
        });
    };

    const quitarParada = (idx) => {
        setForm((prev) => ({
            ...prev,
            paradas_fijas: prev.paradas_fijas.filter((_, i) => i !== idx)
        }));
    };

    const handleGuardarRuta = async (e) => {
        e.preventDefault();
        if (!form.nombre.trim()) {
            setErrorModal('El nombre de la ruta es obligatorio.');
            return;
        }
        setGuardando(true);
        setErrorModal('');
        try {
            const payload = {
                nombre: form.nombre.trim(),
                zona: form.zona || null,
                localidades: form.localidadesTexto.split(',').map((s) => s.trim()).filter(Boolean),
                dia_semana: form.dia_semana,
                franja_horaria: form.franja_horaria,
                repartidor_default_id: form.repartidor_default_id ? Number(form.repartidor_default_id) : null,
                link_google_maps: form.link_google_maps.trim() || null,
                notas: form.notas.trim() || null,
                paradas_fijas: form.paradas_fijas.map((p, idx) => ({ ...p, orden: idx + 1 }))
            };

            if (editandoId) {
                await client.put(`/rutas-predeterminadas/${editandoId}`, payload);
                setAviso(`✅ Ruta "${payload.nombre}" actualizada.`);
            } else {
                await client.post('/rutas-predeterminadas', payload);
                setAviso(`✅ Ruta "${payload.nombre}" creada.`);
            }
            setTimeout(() => setAviso(''), 4500);
            setModalOpen(false);
            if (onRutasChange) await onRutasChange();
        } catch (err) {
            setErrorModal(err.response?.data?.error || 'No se pudo guardar la ruta predeterminada.');
        } finally {
            setGuardando(false);
        }
    };

    const handleAplicarPedidosZona = async (ruta, pedidosCoincidentes) => {
        if (pedidosCoincidentes.length === 0 || aplicandoId === ruta.id) return;
        const ok = window.confirm(
            `¿Vincular ${pedidosCoincidentes.length} pedido(s) activos de esta zona a "${ruta.nombre}" con fecha de hoy (${getFechaHoyLocal()})?`
        );
        if (!ok) return;

        setAplicandoId(ruta.id);
        try {
            const { data } = await client.post(`/rutas-predeterminadas/${ruta.id}/aplicar-pedidos`, {
                remito_ids: pedidosCoincidentes.map((p) => p.id),
                fecha_entrega_programada: getFechaHoyLocal(),
                sobrescribir_repartidor: false
            });
            setAviso(`⚡ ${data.actualizados} pedido(s) organizados dentro de "${data.ruta_nombre}".`);
            setTimeout(() => setAviso(''), 4500);
            if (onOrdersChange) await onOrdersChange();
        } catch (err) {
            setAviso(err.response?.data?.error || 'No se pudo aplicar la ruta a los pedidos.');
            setTimeout(() => setAviso(''), 4500);
        } finally {
            setAplicandoId(null);
        }
    };

    const handleEliminarRuta = async (ruta) => {
        if (eliminandoId) return;
        const ok = window.confirm(`¿Eliminar la ruta predeterminada "${ruta.nombre}"?`);
        if (!ok) return;
        setEliminandoId(ruta.id);
        try {
            await client.delete(`/rutas-predeterminadas/${ruta.id}`);
            setAviso(`🗑️ Ruta "${ruta.nombre}" eliminada.`);
            setTimeout(() => setAviso(''), 4000);
            if (onRutasChange) await onRutasChange();
        } catch (err) {
            setAviso(err.response?.data?.error || 'No se pudo eliminar la ruta.');
        } finally {
            setEliminandoId(null);
        }
    };

    return (
        <div className="stack gap-md">
            {/* CABECERA */}
            <div className="card card-pad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#1A382B' }}>
                        🧭 Rutas Predeterminadas y Carga Directa a Google Maps
                    </h2>
                    <p className="muted text-xs" style={{ margin: '3px 0 0 0' }}>
                        Guardá recorridos habituales por zona/día/horario con paradas fijas o pegá un enlace de Google Maps / My Maps para cargarlo en 1 toque.
                    </p>
                </div>
                <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={abrirModalNueva}
                    style={{ fontWeight: 800 }}
                >
                    + Nueva Ruta Predeterminada
                </button>
            </div>

            <GuiaRapidaBox
                storageKey="rutas_fijas"
                titulo="¿Cómo se usan las Rutas Fijas?"
                resumen="Sirven para no armar de cero los recorridos que se repiten todas las semanas (ej: Zona Oeste Martes):"
                pasos={[
                    { titulo: '1. Creá tus recorridos habituales', texto: 'Tocá "+ Nueva Ruta Predeterminada" para guardar zona, día, horario y paradas fijas.' },
                    { titulo: '2. Sumá los pedidos del día', texto: 'En cada tarjeta podés vincular todos los pedidos activos de esa zona en 1 clic.' },
                    { titulo: '3. Abrí en Google Maps', texto: 'Tocá el botón azul para abrir el recorrido armado en Google Maps (o un link propio de My Maps).' }
                ]}
            />

            {aviso && (
                <div style={{
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: '#ECFDF5',
                    border: '1px solid #A7F3D0',
                    color: '#065F46',
                    fontSize: 13,
                    fontWeight: 700
                }}>
                    {aviso}
                </div>
            )}

            {/* TARJETAS DE RUTAS PREDETERMINADAS */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: 14 }}>
                {rutas.map((ruta) => {
                    const franjaInfo = getFranjaInfo(ruta.franja_horaria);
                    const paradasFijas = Array.isArray(ruta.paradas_fijas) ? ruta.paradas_fijas : [];
                    const pedidosCoincidentes = remitosActivos.filter((r) => pedidoCoincideConRuta(r, ruta));
                    const modoActual = modoPorRuta[ruta.id] || 'combinada';
                    const origenRuta = {
                        lat: ruta.origen_lat ?? DEPOSITO_MIXPOINT.lat,
                        lng: ruta.origen_lng ?? DEPOSITO_MIXPOINT.lng
                    };
                    const paradasParaMaps = modoActual === 'fijas'
                        ? paradasFijas
                        : [...paradasFijas, ...pedidosCoincidentes];
                    const tramosMaps = buildGoogleMapsTramos(paradasParaMaps, origenRuta);

                    return (
                        <div
                            key={ruta.id}
                            className="card"
                            style={{
                                padding: 16,
                                borderRadius: 12,
                                border: '1px solid var(--color-border)',
                                borderTop: '5px solid #1A382B',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                gap: 12
                            }}
                        >
                            <div className="stack gap-xs">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: '#1A382B' }}>
                                            {ruta.nombre}
                                        </h3>
                                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
                                            {ruta.zona && (
                                                <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0' }}>
                                                    📍 {ruta.zona}
                                                </span>
                                            )}
                                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: '#F1F5F9', color: '#334155', border: '1px solid #CBD5E1' }}>
                                                📅 {getDiaLabel(ruta.dia_semana)}
                                            </span>
                                            <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, background: franjaInfo.bg, color: franjaInfo.color, border: `1px solid ${franjaInfo.border}` }}>
                                                {franjaInfo.label}
                                            </span>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', gap: 4 }}>
                                        <button
                                            type="button"
                                            className="btn btn-xs btn-secondary"
                                            onClick={() => abrirModalEditar(ruta)}
                                            title="Editar ruta"
                                        >
                                            ✏️
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-xs btn-secondary"
                                            disabled={eliminandoId === ruta.id}
                                            onClick={() => handleEliminarRuta(ruta)}
                                            title="Eliminar ruta"
                                            style={{ color: '#B91C1C' }}
                                        >
                                            🗑️
                                        </button>
                                    </div>
                                </div>

                                {ruta.repartidor_default_nombre && (
                                    <div style={{ fontSize: 12, fontWeight: 700, color: '#1D4ED8' }}>
                                        🚚 Repartidor habitual: {ruta.repartidor_default_nombre}
                                    </div>
                                )}

                                {Array.isArray(ruta.localidades) && ruta.localidades.length > 0 && (
                                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                                        {ruta.localidades.map((loc) => (
                                            <span
                                                key={loc}
                                                style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 999, background: '#F8FAFC', border: '1px solid #E2E8F0', color: '#475569' }}
                                            >
                                                {loc}
                                            </span>
                                        ))}
                                    </div>
                                )}

                                {paradasFijas.length > 0 && (
                                    <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 8, padding: '8px 10px', marginTop: 4 }}>
                                        <div style={{ fontSize: 11, fontWeight: 800, color: '#334155', marginBottom: 4 }}>
                                            📌 Paradas fijas ({paradasFijas.length}):
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                                            {paradasFijas.slice(0, 4).map((pf, idx) => (
                                                <div key={idx} className="text-xs" style={{ color: '#475569' }}>
                                                    <strong>{idx + 1}. {pf.nombre || pf.direccion}</strong>
                                                    {pf.direccion && pf.nombre ? ` (${pf.direccion})` : ''}
                                                    {pf.horario ? ` · ⏰ ${pf.horario}` : ''}
                                                    {pf.lat != null && pf.lng != null ? ' 📍' : ' ⚠️'}
                                                </div>
                                            ))}
                                            {paradasFijas.length > 4 && (
                                                <div className="text-xs muted">+{paradasFijas.length - 4} parada(s) más...</div>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {ruta.notas && (
                                    <div className="text-xs muted" style={{ fontStyle: 'italic' }}>{ruta.notas}</div>
                                )}
                            </div>

                            {/* SECCIÓN CARGAR EN GOOGLE MAPS */}
                            <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <span style={{ fontSize: 11.5, fontWeight: 700, color: '#334155' }}>
                                        Cargar en Google Maps:
                                    </span>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        <button
                                            type="button"
                                            className={`btn btn-xs ${modoActual === 'combinada' ? 'btn-primary' : 'btn-secondary'}`}
                                            onClick={() => setModoPorRuta((p) => ({ ...p, [ruta.id]: 'combinada' }))}
                                        >
                                            Fijas + Pedidos ({paradasFijas.length + pedidosCoincidentes.length})
                                        </button>
                                        {paradasFijas.length > 0 && (
                                            <button
                                                type="button"
                                                className={`btn btn-xs ${modoActual === 'fijas' ? 'btn-primary' : 'btn-secondary'}`}
                                                onClick={() => setModoPorRuta((p) => ({ ...p, [ruta.id]: 'fijas' }))}
                                            >
                                                Solo Fijas ({paradasFijas.length})
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    {ruta.link_google_maps && (
                                        <a
                                            href={ruta.link_google_maps}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-sm"
                                            style={{ background: '#0F766E', color: '#FFFFFF', border: 'none', fontWeight: 700, textDecoration: 'none' }}
                                        >
                                            🗺️ Abrir link Google Maps guardado
                                        </a>
                                    )}
                                    {tramosMaps.length > 0 ? tramosMaps.map((tr) => (
                                        <a
                                            key={tr.tramo}
                                            href={tr.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="btn btn-sm"
                                            style={{ flex: 1, justifyContent: 'center', background: '#1A73E8', color: '#FFFFFF', border: 'none', fontWeight: 700, textDecoration: 'none' }}
                                        >
                                            🧭 {tramosMaps.length > 1 ? `Tramo ${tr.tramo} (${tr.desde}–${tr.hasta})` : `Cargar en Google Maps (${tr.cantidad})`}
                                        </a>
                                    )) : !ruta.link_google_maps && (
                                        <span className="text-xs muted">Sin paradas fijas ni pedidos coincidentes hoy.</span>
                                    )}
                                </div>

                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-xs"
                                        disabled={pedidosCoincidentes.length === 0 || aplicandoId === ruta.id}
                                        onClick={() => handleAplicarPedidosZona(ruta, pedidosCoincidentes)}
                                        style={{ flex: 1, fontWeight: 700 }}
                                    >
                                        {aplicandoId === ruta.id
                                            ? '⏳ Aplicando...'
                                            : `⚡ Aplicar a pedidos de la zona (${pedidosCoincidentes.length})`}
                                    </button>
                                    {onVerMaterialesRuta && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-xs"
                                            disabled={pedidosCoincidentes.length === 0}
                                            onClick={() => onVerMaterialesRuta(pedidosCoincidentes, `Ruta: ${ruta.nombre}`)}
                                            style={{ fontWeight: 700 }}
                                        >
                                            📦 Ver materiales ({pedidosCoincidentes.length})
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* MODAL CREAR / EDITAR RUTA PREDETERMINADA */}
            {modalOpen && (
                <Modal
                    title={editandoId ? '✏️ Editar Ruta Predeterminada' : '🧭 Nueva Ruta Predeterminada'}
                    onClose={() => setModalOpen(false)}
                    width={640}
                >
                    <form onSubmit={handleGuardarRuta} className="stack gap-md">
                        {errorModal && <div className="alert-banner error">{errorModal}</div>}

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                            <div className="field" style={{ margin: 0 }}>
                                <label>Nombre de la ruta *</label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Ej: Zona Oeste · Martes Mañana"
                                    value={form.nombre}
                                    onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                                />
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label>Macro-Zona</label>
                                <select
                                    value={form.zona}
                                    onChange={(e) => setForm({ ...form, zona: e.target.value })}
                                >
                                    {ZONAS_MACRO.map((z) => (
                                        <option key={z} value={z}>{z}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="field" style={{ margin: 0 }}>
                            <label>Localidades que abarca (separadas por coma)</label>
                            <input
                                type="text"
                                placeholder="Ej: Ituzaingó, Castelar, Morón, Haedo"
                                value={form.localidadesTexto}
                                onChange={(e) => setForm({ ...form, localidadesTexto: e.target.value })}
                            />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                            <div className="field" style={{ margin: 0 }}>
                                <label>Día habitual</label>
                                <select
                                    value={form.dia_semana}
                                    onChange={(e) => setForm({ ...form, dia_semana: e.target.value })}
                                >
                                    {DIAS_SEMANA.map((d) => (
                                        <option key={d.value} value={d.value}>{d.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label>Franja horaria</label>
                                <select
                                    value={form.franja_horaria}
                                    onChange={(e) => setForm({ ...form, franja_horaria: e.target.value })}
                                >
                                    {FRANJAS_HORARIAS.map((f) => (
                                        <option key={f.value} value={f.value}>{f.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div className="field" style={{ margin: 0 }}>
                                <label>Repartidor por defecto</label>
                                <select
                                    value={form.repartidor_default_id}
                                    onChange={(e) => setForm({ ...form, repartidor_default_id: e.target.value })}
                                >
                                    <option value="">Sin repartidor fijo</option>
                                    {usuariosEquipo.map((u) => (
                                        <option key={u.id} value={u.id}>{u.nombre}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="field" style={{ margin: 0 }}>
                            <label>Link directo de Google Maps / My Maps (opcional)</label>
                            <input
                                type="url"
                                placeholder="https://www.google.com/maps/dir/..."
                                value={form.link_google_maps}
                                onChange={(e) => setForm({ ...form, link_google_maps: e.target.value })}
                            />
                        </div>

                        {/* CONSTRUCTOR DE PARADAS FIJAS */}
                        <div style={{ padding: 12, borderRadius: 10, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: '#1A382B', marginBottom: 8 }}>
                                📌 Paradas fijas de esta ruta ({form.paradas_fijas.length})
                            </div>

                            {/* Sumar desde Clientes */}
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                                <input
                                    type="text"
                                    value={clienteFiltro}
                                    onChange={(e) => setClienteFiltro(e.target.value)}
                                    placeholder="Buscar cliente..."
                                    style={{ width: 150, padding: '5px 8px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <select
                                    value={clientePickId}
                                    onChange={(e) => setClientePickId(e.target.value)}
                                    style={{ flex: 1, minWidth: 160, padding: '5px 8px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1', background: '#FFFFFF' }}
                                >
                                    <option value="">Elegir cliente para sumar parada...</option>
                                    {clientesFiltrados.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {c.razon_social} {c.localidad ? `(${c.localidad})` : ''}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-xs"
                                    disabled={!clientePickId}
                                    onClick={handleAgregarParadaCliente}
                                    style={{ fontWeight: 700 }}
                                >
                                    + Sumar cliente
                                </button>
                            </div>

                            {/* Sumar parada manual */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr 1fr 0.8fr auto', gap: 6, alignItems: 'center', marginBottom: 10 }}>
                                <input
                                    type="text"
                                    placeholder="Nombre / Ref."
                                    value={manualNombre}
                                    onChange={(e) => setManualNombre(e.target.value)}
                                    style={{ padding: '5px 7px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <input
                                    type="text"
                                    placeholder="Calle y altura *"
                                    value={manualDir}
                                    onChange={(e) => setManualDir(e.target.value)}
                                    style={{ padding: '5px 7px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <input
                                    type="text"
                                    placeholder="Localidad"
                                    value={manualLoc}
                                    onChange={(e) => setManualLoc(e.target.value)}
                                    style={{ padding: '5px 7px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <input
                                    type="text"
                                    placeholder="Hora (09:30)"
                                    value={manualHorario}
                                    onChange={(e) => setManualHorario(e.target.value)}
                                    style={{ padding: '5px 7px', fontSize: 12, borderRadius: 6, border: '1px solid #CBD5E1' }}
                                />
                                <button
                                    type="button"
                                    className="btn btn-primary btn-xs"
                                    disabled={!manualDir.trim() && !manualLoc.trim()}
                                    onClick={handleAgregarParadaManual}
                                >
                                    +
                                </button>
                            </div>

                            {form.paradas_fijas.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                                    {form.paradas_fijas.map((p, idx) => (
                                        <div
                                            key={idx}
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                gap: 8,
                                                background: '#FFFFFF',
                                                padding: '6px 8px',
                                                borderRadius: 6,
                                                border: '1px solid #E2E8F0',
                                                fontSize: 12
                                            }}
                                        >
                                            <div style={{ minWidth: 0 }}>
                                                <strong>#{idx + 1} {p.nombre}</strong> — {p.direccion}
                                                {p.localidad ? ` (${p.localidad})` : ''}
                                                {p.horario ? ` · ⏰ ${p.horario}` : ''}
                                                <span style={{ marginLeft: 6, fontSize: 10.5, color: p.lat != null ? '#047857' : '#B45309' }}>
                                                    {p.lat != null ? '📍 Ubicada' : '🔍 Se geocodifica al guardar'}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                                <button type="button" className="btn btn-xs btn-secondary" disabled={idx === 0} onClick={() => moverParada(idx, -1)}>▲</button>
                                                <button type="button" className="btn btn-xs btn-secondary" disabled={idx === form.paradas_fijas.length - 1} onClick={() => moverParada(idx, 1)}>▼</button>
                                                <button type="button" className="btn btn-xs btn-secondary" onClick={() => quitarParada(idx)} style={{ color: '#B91C1C' }}>✕</button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="field" style={{ margin: 0 }}>
                            <label>Notas internas (opcional)</label>
                            <input
                                type="text"
                                placeholder="Observaciones del recorrido, accesos, peajes..."
                                value={form.notas}
                                onChange={(e) => setForm({ ...form, notas: e.target.value })}
                            />
                        </div>

                        <div className="row gap-sm" style={{ justifyContent: 'flex-end' }}>
                            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                                Cancelar
                            </button>
                            <button type="submit" className="btn btn-primary" disabled={guardando}>
                                {guardando ? '⏳ Guardando y ubicando paradas...' : '💾 Guardar Ruta'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    );
}
