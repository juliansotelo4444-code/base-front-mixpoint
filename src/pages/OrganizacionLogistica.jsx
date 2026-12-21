import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../api/client';
import { useAuth } from '../context/AuthContext';
import useKanbanSocket from '../hooks/useKanbanSocket';
import OrganizadorPedidosPanel from '../components/OrganizadorPedidosPanel';
import ArmadorTramosPanel from '../components/ArmadorTramosPanel';
import SalidaMaterialesPanel from '../components/SalidaMaterialesPanel';
import RutasPredeterminadasPanel from '../components/RutasPredeterminadasPanel';
import ActiveOrdersMap from '../components/ActiveOrdersMap';
import HojaDeRutaModal from '../components/HojaDeRutaModal';
import RemitoImprimible from '../components/RemitoImprimible';
import EtiquetaDespachoModal from '../components/EtiquetaDespachoModal';
import EnviarConductorModal from '../components/EnviarConductorModal';
import { getLocalOrderById } from '../db/localDb';

const VISTAS_VALIDAS = ['organizar', 'tramos', 'materiales', 'rutas', 'mapa'];

export default function OrganizacionLogistica() {
    const { tienePermiso } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const vistaQuery = searchParams.get('vista');
    const [vistaActual, setVistaActual] = useState(() => (
        VISTAS_VALIDAS.includes(vistaQuery) ? vistaQuery : 'organizar'
    ));

    const [remitos, setRemitos] = useState([]);
    const [usuariosEquipo, setUsuariosEquipo] = useState([]);
    const [rutasPredeterminadas, setRutasPredeterminadas] = useState([]);
    const [loading, setLoading] = useState(true);
    const [materialesFiltro, setMaterialesFiltro] = useState({ remitos: null, titulo: '' });
    const [tramosDraft, setTramosDraft] = useState({ remitos: null, titulo: '' });
    const [conductorModal, setConductorModal] = useState(null); // { remitos, titulo, defaultDriverId, tramosMaps }
    const [hojaDeRutaIds, setHojaDeRutaIds] = useState(null);
    const [filtroMapaDriver, setFiltroMapaDriver] = useState('todos');
    const [remitoImprimir, setRemitoImprimir] = useState(null);
    const [etiquetaTarget, setEtiquetaTarget] = useState(null);
    const lastLocalMutationRef = useRef(0);
    const socketTimerRef = useRef(null);

    useEffect(() => {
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

    const remitosActivos = useMemo(
        () => remitos.filter((r) => ['en_camino', 'en_preparacion', 'pendiente', 'esperando_pago'].includes(r.estado)),
        [remitos]
    );

    const kpis = useMemo(() => {
        const totalBultos = remitosActivos.reduce((acc, r) => acc + Math.max(1, Number(r.bultos) || 1), 0);
        const totalKg = Math.round(remitosActivos.reduce((acc, r) => acc + (Number(r.peso_kg) || 0), 0) * 100) / 100;
        const programados = remitosActivos.filter((r) => Boolean(r.fecha_entrega_programada)).length;
        const sinRepartidor = remitosActivos.filter((r) => !r.repartidor_asignado_id).length;
        return { activos: remitosActivos.length, totalBultos, totalKg, programados, sinRepartidor };
    }, [remitosActivos]);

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

    const abrirArmarTramos = useCallback((lista, titulo = '') => {
        setTramosDraft({ remitos: lista, titulo });
        cambiarVista('tramos');
    }, [cambiarVista]);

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
            {/* CABECERA COMPACTA CON RESUMEN EN 1 LÍNEA (ZONAS VISIBLES SIN SCROLL) */}
            <div className="spread page-header" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                    <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0, color: 'var(--color-primary-dark)' }}>
                        📦 Organización Logística
                    </h1>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                        <span className="badge badge-neutral" style={{ fontWeight: 700 }}>
                            {kpis.activos} activos · {kpis.totalBultos} bultos · {kpis.totalKg} kg
                        </span>
                        <span className={`badge ${kpis.sinRepartidor > 0 ? 'badge-warning' : 'badge-success'}`} style={{ fontWeight: 700 }}>
                            {kpis.sinRepartidor > 0 ? `🟡 ${kpis.sinRepartidor} sin chofer` : '✅ Todos con chofer'}
                        </span>
                        <span className="badge badge-neutral" style={{ fontWeight: 600 }}>
                            📅 {kpis.programados} prog. · {kpis.activos - kpis.programados} sin día
                        </span>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    {tienePermiso('/deposito-kanban') && (
                        <Link to="/deposito-kanban" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            📋 Depósito
                        </Link>
                    )}
                    {tienePermiso('/mi-ruta') && (
                        <Link to="/mi-ruta" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            🚚 Mi Ruta
                        </Link>
                    )}
                    {tienePermiso('/remitos') && (
                        <Link to="/remitos" className="btn btn-secondary btn-sm" style={{ textDecoration: 'none', fontWeight: 700 }}>
                            📄 Remitos
                        </Link>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={cargar}>
                        🔄 Actualizar
                    </button>
                </div>
            </div>

            {/* 5 PESTAÑAS CORTAS Y CLARAS */}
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
                    { id: 'organizar', label: `📍 Pedidos por Zona (${remitosActivos.length})` },
                    { id: 'tramos', label: '🗺️ Armar Tramos y Enviar' },
                    { id: 'materiales', label: '📦 Salida de Materiales' },
                    { id: 'rutas', label: `🧭 Rutas Fijas (${rutasPredeterminadas.length})` },
                    { id: 'mapa', label: '🗺️ Mapa' }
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

            {loading ? (
                <div className="card card-pad muted" style={{ textAlign: 'center', padding: 36 }}>
                    Cargando organización logística...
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
                            onVerMaterialesGrupo={(lista, titulo) => {
                                setMaterialesFiltro({ remitos: lista, titulo });
                                cambiarVista('materiales');
                            }}
                            onArmarTramos={abrirArmarTramos}
                            onEnviarConductor={abrirEnviarConductor}
                            onVerRemito={abrirDetalleRemito}
                        />
                    )}

                    {vistaActual === 'tramos' && (
                        <ArmadorTramosPanel
                            remitosActivos={remitosActivos}
                            remitosIniciales={tramosDraft.remitos}
                            tituloInicial={tramosDraft.titulo}
                            usuariosEquipo={usuariosEquipo}
                            onSaved={() => {
                                lastLocalMutationRef.current = Date.now();
                                cargar();
                            }}
                            onEnviarConductor={abrirEnviarConductor}
                            onAbrirHojaA4={(ids) => setHojaDeRutaIds(ids)}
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
                </>
            )}

            {/* MODAL ENVIAR DETALLE AL CONDUCTOR (WHATSAPP / COPIAR) */}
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
