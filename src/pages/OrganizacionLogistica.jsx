import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import client from '../api/client';
import useKanbanSocket from '../hooks/useKanbanSocket';
import OrganizadorPedidosPanel from '../components/OrganizadorPedidosPanel';
import SalidaMaterialesPanel from '../components/SalidaMaterialesPanel';
import RutasPredeterminadasPanel from '../components/RutasPredeterminadasPanel';
import ActiveOrdersMap from '../components/ActiveOrdersMap';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import RemitoImprimible from '../components/RemitoImprimible';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import EnviarConductorModal from '../components/EnviarConductorModal';
import GuiaRapidaBox from '../components/GuiaRapidaBox';
import { getLocalOrderById } from '../db/localDb';

const VISTAS_VALIDAS = ['organizar', 'materiales', 'mapa', 'rutas'];
const ESTADOS_ACTIVOS_LOGISTICA = new Set(['pendiente', 'en_preparacion', 'esperando_pago', 'en_camino']);
const DIAS_PEDIDO_VIEJO = 14;

const TAB_AYUDAS = {
    organizar: '🚚 Elegí pedidos por dirección a la izquierda, armá el viaje a la derecha con orden automático desde San Isidro 2135 y mandalo al chofer o abrí Google Maps.',
    materiales: '📦 Suma automáticamente los kilos y unidades de todos los pedidos activos (o solo de un viaje) para cargar la camioneta sin que falte nada.',
    mapa: '🗺️ Visualizá todos los pedidos en el mapa, asigná chofer por zona o corregí un pin arrastrándolo si la dirección no quedó exacta.',
    rutas: '⭐ Guardá recorridos fijos por zona, día u horario (o pegá links de Google Maps / My Maps) para repetirlos en 1 clic.'
};

function esPedidoViejo(r, diasMax = DIAS_PEDIDO_VIEJO) {
    const raw = String(r?.fecha || '').slice(0, 10);
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return false;
    const fechaPedido = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const ahora = new Date();
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    return (hoy - fechaPedido) / (1000 * 60 * 60 * 24) > diasMax;
}

export default function OrganizacionLogistica() {
    const [searchParams, setSearchParams] = useSearchParams();
    const vistaQuery = searchParams.get('vista');
    const [vistaActual, setVistaActual] = useState(() => {
        if (vistaQuery === 'tramos') return 'organizar';
        return VISTAS_VALIDAS.includes(vistaQuery) ? vistaQuery : 'organizar';
    });

    const [remitos, setRemitos] = useState([]);
    const [usuariosEquipo, setUsuariosEquipo] = useState([]);
    const [rutasPredeterminadas, setRutasPredeterminadas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [mostrarViejos, setMostrarViejos] = useState(false);
    const [cerrandoViejos, setCerrandoViejos] = useState(false);
    const [avisoLogistica, setAvisoLogistica] = useState('');
    const [materialesFiltro, setMaterialesFiltro] = useState({ remitos: null, titulo: '' });
    const [conductorModal, setConductorModal] = useState(null);
    const [hojaDeRutaIds, setHojaDeRutaIds] = useState(null);
    const [filtroMapaDriver, setFiltroMapaDriver] = useState('todos');
    const [remitoImprimir, setRemitoImprimir] = useState(null);
    const [etiquetaTarget, setEtiquetaTarget] = useState(null);
    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);

    useEffect(() => {
        if (vistaQuery === 'tramos') {
            setVistaActual('organizar');
            return;
        }
        if (VISTAS_VALIDAS.includes(vistaQuery) && vistaQuery !== vistaActual) {
            setVistaActual(vistaQuery);
        }
    }, [vistaQuery, vistaActual]);

    const cambiarVista = useCallback((nextVista) => {
        setVistaActual(nextVista);
        setSearchParams(nextVista === 'organizar' ? {} : { vista: nextVista }, { replace: true });
    }, [setSearchParams]);

    const cargarEquipoYRutas = useCallback(async () => {
        const [resUsuarios, resRutas] = await Promise.all([
            client.get('/usuarios/equipo').catch(() => ({ data: [] })),
            client.get('/rutas-predeterminadas').catch(() => ({ data: [] }))
        ]);
        setUsuariosEquipo(Array.isArray(resUsuarios.data) ? resUsuarios.data : []);
        setRutasPredeterminadas(Array.isArray(resRutas.data) ? resRutas.data : []);
    }, []);

    const cargar = useCallback(async () => {
        try {
            const resRemitos = await client.get('/remitos');
            setRemitos(Array.isArray(resRemitos.data) ? resRemitos.data : []);
        } catch (err) {
            console.error('Error cargando organización logística:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        cargarEquipoYRutas();
        cargar();
        return () => {
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
        };
    }, [cargarEquipoYRutas, cargar]);

    const recargarRutas = useCallback(async () => {
        const { data } = await client.get('/rutas-predeterminadas').catch(() => ({ data: [] }));
        setRutasPredeterminadas(Array.isArray(data) ? data : []);
    }, []);

    const handleSocketEvento = useCallback((evento) => {
        if ([
            'remito:creado',
            'remito:editado',
            'remito:estado_cambiado',
            'remito:pago_cambiado',
            'remito:repartidor_asignado',
            'remito:ubicacion_actualizada',
            'remito:programacion_actualizada',
            'kanban:movido',
            'kanban:batch_actualizado',
            'remito:asignado',
            'remito:liberado'
        ].includes(evento)) {
            if (Date.now() - lastLocalMutationRef.current < 1500) return;
            if (socketTimerRef.current) clearTimeout(socketTimerRef.current);
            socketTimerRef.current = setTimeout(() => {
                cargar();
            }, 500);
        }
    }, [cargar]);

    useKanbanSocket(handleSocketEvento);

    const remitosActivosTodos = useMemo(
        () => remitos.filter((r) => ESTADOS_ACTIVOS_LOGISTICA.has(String(r?.estado || '').trim().toLowerCase())),
        [remitos]
    );

    const { remitosRecientes, remitosViejos } = useMemo(() => {
        const recientes = [];
        const viejos = [];
        for (const r of remitosActivosTodos) {
            if (esPedidoViejo(r, DIAS_PEDIDO_VIEJO)) viejos.push(r);
            else recientes.push(r);
        }
        return { remitosRecientes: recientes, remitosViejos: viejos };
    }, [remitosActivosTodos]);

    const remitosActivos = useMemo(
        () => (mostrarViejos ? remitosActivosTodos : remitosRecientes),
        [mostrarViejos, remitosActivosTodos, remitosRecientes]
    );

    const kpis = useMemo(() => {
        const totalBultos = remitosActivos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const sinRepartidor = remitosActivos.filter((r) => !r.repartidor_asignado_id).length;
        return { activos: remitosActivos.length, totalBultos, sinRepartidor };
    }, [remitosActivos]);

    const handleMarcarEntregado = useCallback(async (remito) => {
        if (!remito?.id) return false;
        try {
            await client.put(`/remitos/${remito.id}/estado`, { estado: 'entregado' });
            lastLocalMutationRef.current = Date.now();
            setRemitos((prev) => prev.map((r) => (
                Number(r.id) === Number(remito.id) ? { ...r, estado: 'entregado', stock_descontado: true } : r
            )));
            return true;
        } catch (err) {
            setAvisoLogistica(`⚠️ ${err.response?.data?.error || `No se pudo marcar ${remito.numero} como entregado.`}`);
            return false;
        }
    }, []);

    const handleCerrarViejosComoEntregados = useCallback(async () => {
        if (cerrandoViejos || remitosViejos.length === 0) return;
        const ids = remitosViejos.map((r) => Number(r.id)).filter(Boolean);
        const ok = window.confirm(
            `¿Marcar estos ${ids.length} pedidos viejos (de hace más de ${DIAS_PEDIDO_VIEJO} días) como ENTREGADOS?\n\n` +
            `Saldrán de Logística y Depósito.\n` +
            `Si ya tenían stock descontado o cargo en cuenta corriente, NO se duplicará nada.`
        );
        if (!ok) return;
        setCerrandoViejos(true);
        try {
            const { data } = await client.post('/remitos/marcar-entregados-lote', { remito_ids: ids });
            lastLocalMutationRef.current = Date.now();
            const cerradosSet = new Set((data?.remito_ids || ids).map(Number));
            setRemitos((prev) => prev.map((r) => (
                cerradosSet.has(Number(r.id)) ? { ...r, estado: 'entregado', stock_descontado: true } : r
            )));
            setMostrarViejos(false);
            setAvisoLogistica(`✅ Se cerraron ${data?.actualizados ?? cerradosSet.size} pedidos viejos como entregados sin duplicar stock ni saldos.`);
        } catch (err) {
            setAvisoLogistica(`⚠️ ${err.response?.data?.error || 'No se pudieron cerrar los pedidos viejos.'}`);
        } finally {
            setCerrandoViejos(false);
        }
    }, [cerrandoViejos, remitosViejos]);

    const handleMapOrdersChange = useCallback((evt) => {
        if ((evt?.type === 'repartidor' || evt?.type === 'ubicacion') && evt.remito) {
            setRemitos((prev) => prev.map((r) => (r.id === evt.remito.id ? { ...r, ...evt.remito } : r)));
        } else {
            cargar();
        }
    }, [cargar]);

    const abrirEnviarConductor = useCallback((lista, titulo = '', defaultDriverId = '', tramosMaps = null) => {
        if (!Array.isArray(lista) || lista.length === 0) return;
        setConductorModal({ remitos: lista, titulo, defaultDriverId, tramosMaps });
    }, []);

    async function abrirDetalleRemito(r) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setRemitoImprimir((await getLocalOrderById(r.id)) || r);
            return;
        }
        try {
            const { data } = await client.get(`/remitos/${r.id}`, { params: { _t: Date.now() } });
            setRemitoImprimir(data);
        } catch {
            setRemitoImprimir((await getLocalOrderById(r.id)) || r);
        }
    }

    return (
        <div className="stack gap-md">
            {/* CABECERA ULTRA LIMPIA */}
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0, color: 'var(--color-primary-dark)' }}>
                        🚚 Logística y Armado de Viajes
                    </h1>
                    <p className="muted text-sm" style={{ marginTop: 4 }}>
                        <strong>{kpis.activos}</strong> pedidos para entregar · <strong>{kpis.totalBultos}</strong> bultos ·{' '}
                        <strong style={{ color: kpis.sinRepartidor > 0 ? '#B45309' : '#047857' }}>
                            {kpis.sinRepartidor > 0 ? `${kpis.sinRepartidor} sin chofer` : 'todos con chofer'}
                        </strong>
                    </p>
                </div>

                <button type="button" className="btn btn-secondary btn-sm" onClick={cargar} style={{ fontWeight: 700 }}>
                    🔄 Actualizar
                </button>
            </div>

            <GuiaRapidaBox
                storageKey="logistica_principal"
                titulo="¿Cómo se usa Logística y Armado de Viajes?"
                resumen="Todo se arma desde el depósito de San Isidro 2135 (Ituzaingó). En 3 pasos dejás listo el recorrido del chofer:"
                pasos={[
                    { titulo: '1. Elegí pedidos a la izquierda', texto: 'Filtrá por zona o buscá por calle. Tocá "+ Sumar →" para agregarlos al viaje (o "✅" si ya se entregó).' },
                    { titulo: '2. Revisá el orden automático', texto: 'El sistema los ordena por recorrido más corto. Si querés cambiar el orden a mano, usá las flechas ↑ / ↓.' },
                    { titulo: '3. Guardá o mandá al chofer', texto: 'Tocá "Guardar viaje" (aparece ordenado en Mi Ruta), abrí Google Maps o mandalo por WhatsApp con todos los datos.' }
                ]}
            />

            {avisoLogistica && (
                <div
                    className="alert-banner"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        background: avisoLogistica.startsWith('⚠️') ? '#FEF2F2' : '#ECFDF5',
                        border: avisoLogistica.startsWith('⚠️') ? '1px solid #FECACA' : '1px solid #A7F3D0',
                        color: avisoLogistica.startsWith('⚠️') ? '#991B1B' : '#065F46',
                        fontWeight: 700
                    }}
                >
                    <span>{avisoLogistica}</span>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAvisoLogistica('')}
                        style={{ padding: '2px 8px', color: 'inherit' }}
                        title="Cerrar aviso"
                    >
                        ✕
                    </button>
                </div>
            )}

            {remitosViejos.length > 0 && (
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: '#FFFBEB',
                    border: '1px solid #FCD34D',
                    color: '#92400E',
                    fontSize: 13
                }}>
                    <span>
                        ⚠️ Hay <strong>{remitosViejos.length} pedidos viejos</strong> (de hace más de {DIAS_PEDIDO_VIEJO} días) sin cerrar como entregados —{' '}
                        {mostrarViejos ? 'mostrándolos ahora.' : 'ocultos para no entorpecer.'}
                        <span style={{ display: 'block', fontSize: 11.5, marginTop: 2, opacity: 0.9 }}>
                            Se ocultan solos para armar viajes solo con los pedidos actuales. Al marcarlos como entregados <strong>no se duplica stock ni saldos</strong> ya descontados.
                        </span>
                    </span>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setMostrarViejos((prev) => !prev)}
                            style={{ fontWeight: 700, padding: '4px 10px' }}
                        >
                            {mostrarViejos ? '🙈 Ocultar viejos' : `👁️ Ver esos ${remitosViejos.length}`}
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm"
                            disabled={cerrandoViejos}
                            onClick={handleCerrarViejosComoEntregados}
                            style={{
                                background: '#059669',
                                color: '#FFFFFF',
                                border: 'none',
                                fontWeight: 800,
                                padding: '4px 10px'
                            }}
                        >
                            {cerrandoViejos ? 'Cerrando…' : `✅ Marcar los ${remitosViejos.length} como entregados`}
                        </button>
                    </div>
                </div>
            )}

            {/* 4 PESTAÑAS CLARAS */}
            <div style={{
                display: 'flex',
                gap: 6,
                flexWrap: 'wrap',
                padding: 5,
                borderRadius: 12,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)'
            }}>
                {[
                    { id: 'organizar', label: `🚚 Armar Viajes (${remitosActivos.length})` },
                    { id: 'materiales', label: '📦 Qué Cargar' },
                    { id: 'mapa', label: '🗺️ Ver Mapa' },
                    { id: 'rutas', label: `⭐ Rutas Fijas (${rutasPredeterminadas.length})` }
                ].map((tabItem) => (
                    <button
                        key={tabItem.id}
                        type="button"
                        className={`btn btn-sm ${vistaActual === tabItem.id ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => cambiarVista(tabItem.id)}
                        style={{ flex: 1, minWidth: 140, justifyContent: 'center', fontWeight: 800 }}
                    >
                        {tabItem.label}
                    </button>
                ))}
            </div>

            {TAB_AYUDAS[vistaActual] && (
                <div style={{
                    padding: '7px 12px',
                    borderRadius: 9,
                    background: 'var(--color-surface-sunken)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-muted)',
                    fontSize: 12.5,
                    fontWeight: 600
                }}>
                    {TAB_AYUDAS[vistaActual]}
                </div>
            )}

            {loading ? (
                <div className="card card-pad muted" style={{ textAlign: 'center', padding: 36 }}>
                    Cargando pedidos…
                </div>
            ) : (
                <>
                    {vistaActual === 'organizar' && (
                        <OrganizadorPedidosPanel
                            remitos={remitosActivos}
                            usuariosEquipo={usuariosEquipo}
                            rutasPredeterminadas={rutasPredeterminadas}
                            onUpdated={(actualizado) => {
                                lastLocalMutationRef.current = Date.now();
                                if (actualizado && actualizado.id) {
                                    setRemitos((prev) => prev.map((r) => (Number(r.id) === Number(actualizado.id) ? { ...r, ...actualizado } : r)));
                                } else {
                                    cargar();
                                }
                            }}
                            onMarcarEntregado={handleMarcarEntregado}
                            onVerMaterialesGrupo={(lista, titulo) => {
                                setMaterialesFiltro({ remitos: lista, titulo });
                                cambiarVista('materiales');
                            }}
                            onEnviarConductor={abrirEnviarConductor}
                            onAbrirHojaA4={(ids) => setHojaDeRutaIds(ids)}
                            onVerRemito={abrirDetalleRemito}
                        />
                    )}

                    {vistaActual === 'materiales' && (
                        <SalidaMaterialesPanel
                            remitos={materialesFiltro.remitos || remitosActivos}
                            tituloFiltro={materialesFiltro.titulo}
                            onLimpiarFiltro={() => setMaterialesFiltro({ remitos: null, titulo: '' })}
                            onAbrirHojaA4={(ids) => setHojaDeRutaIds(ids)}
                        />
                    )}

                    {vistaActual === 'mapa' && (
                        <ActiveOrdersMap
                            remitos={remitosActivos}
                            usuarios={usuariosEquipo}
                            selectedDriverFilter={filtroMapaDriver}
                            onSelectDriverFilter={setFiltroMapaDriver}
                            onOrdersChange={handleMapOrdersChange}
                            onVerRemito={(r) => abrirDetalleRemito(r)}
                            height={540}
                        />
                    )}

                    {vistaActual === 'rutas' && (
                        <RutasPredeterminadasPanel
                            remitosActivos={remitosActivos}
                            usuariosEquipo={usuariosEquipo}
                            rutas={rutasPredeterminadas}
                            onRutasChange={recargarRutas}
                            onOrdersChange={() => cargar()}
                            onVerMaterialesRuta={(lista, titulo) => {
                                setMaterialesFiltro({ remitos: lista, titulo });
                                cambiarVista('materiales');
                            }}
                        />
                    )}
                </>
            )}

            {/* MODAL MANDAR AL CHOFER (TODO JUNTO O UNO POR UNO) */}
            <EnviarConductorModal
                isOpen={Boolean(conductorModal)}
                onClose={() => setConductorModal(null)}
                remitos={conductorModal?.remitos || []}
                titulo={conductorModal?.titulo || ''}
                usuariosEquipo={usuariosEquipo}
                defaultDriverId={conductorModal?.defaultDriverId || ''}
                tramosMaps={conductorModal?.tramosMaps || null}
            />

            {/* MODAL HOJA DE RUTA / PICKING A4 */}
            {Array.isArray(hojaDeRutaIds) && hojaDeRutaIds.length > 0 && (
                <HojaDeRutaModal
                    remitoIds={hojaDeRutaIds}
                    onClose={() => setHojaDeRutaIds(null)}
                />
            )}

            {/* MODAL REMITO IMPRIMIBLE */}
            {remitoImprimir && (
                <RemitoImprimible
                    remito={remitoImprimir}
                    onClose={() => setRemitoImprimir(null)}
                    onAbrirEtiquetas={(r) => {
                        setRemitoImprimir(null);
                        setEtiquetaTarget(r);
                    }}
                />
            )}

            {/* MODAL ETIQUETAS DE DESPACHO */}
            {etiquetaTarget && (
                <EtiquetaDespachoModal
                    remito={etiquetaTarget}
                    onClose={() => setEtiquetaTarget(null)}
                />
            )}
        </div>
    );
}
