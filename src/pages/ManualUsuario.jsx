import { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
    IconManual, IconBuscar, IconChevron, IconRemito, IconRecepcion,
    IconProducto, IconClientes, IconProveedores, IconUsuarios,
    IconMix, IconSync, IconBanco, IconReporte, IconFlyer, IconCarrito,
    IconDashboard, IconCamion, IconBot, IconCampana, IconGastos
} from '../components/Icons';
import TutorialVideoPlayer from '../components/TutorialVideoPlayer';
import { SECCIONES_MANUAL } from '../data/manualContenido';

const ICONOS_POR_KEY = {
    IconDashboard,
    IconCamion,
    IconBot,
    IconBanco,
    IconCampana,
    IconRemito,
    IconRecepcion,
    IconCarrito,
    IconMix,
    IconFlyer,
    IconProducto,
    IconClientes,
    IconReporte,
    IconProveedores,
    IconUsuarios,
    IconSync,
    IconGastos,
    IconManual
};

export default function ManualUsuario() {
    const [busqueda, setBusqueda] = useState('');
    const [filtroTipo, setFiltroTipo] = useState('todos'); // 'todos' | 'nuevos' | 'video'
    const [seccionSeleccionada, setSeccionSeleccionada] = useState(SECCIONES_MANUAL[0].id);
    const [mediaTab, setMediaTab] = useState('video'); // 'video' | 'imagen'
    const [imagenZoom, setImagenZoom] = useState(null); // { src, titulo }

    const conteos = useMemo(() => ({
        todos: SECCIONES_MANUAL.length,
        nuevos: SECCIONES_MANUAL.filter((s) => s.esNuevo).length,
        video: SECCIONES_MANUAL.filter((s) => Boolean(s.videoTutorial)).length
    }), []);

    const seccionesFiltradas = useMemo(() => {
        let base = SECCIONES_MANUAL;
        if (filtroTipo === 'nuevos') {
            base = base.filter((s) => s.esNuevo);
        } else if (filtroTipo === 'video') {
            base = base.filter((s) => Boolean(s.videoTutorial));
        }

        if (!busqueda.trim()) return base;
        const q = busqueda.toLowerCase();
        return base.filter((sec) =>
            sec.titulo.toLowerCase().includes(q)
            || sec.resumen.toLowerCase().includes(q)
            || sec.contenido.some((c) => c.subtitulo.toLowerCase().includes(q) || c.detalle.toLowerCase().includes(q))
            || (sec.tips && sec.tips.some((t) => t.toLowerCase().includes(q)))
            || (sec.videoTutorial?.escenas?.some((e) => e.titulo.toLowerCase().includes(q) || e.subtitulo.toLowerCase().includes(q)))
        );
    }, [busqueda, filtroTipo]);

    const seccionActiva = useMemo(() => {
        return seccionesFiltradas.find((s) => s.id === seccionSeleccionada)
            || SECCIONES_MANUAL.find((s) => s.id === seccionSeleccionada && filtroTipo === 'todos' && !busqueda.trim())
            || seccionesFiltradas[0]
            || null;
    }, [seccionSeleccionada, seccionesFiltradas, filtroTipo, busqueda]);

    useEffect(() => {
        if (!imagenZoom) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setImagenZoom(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [imagenZoom]);

    const handleSeleccionarSeccion = (sec) => {
        setSeccionSeleccionada(sec.id);
        if (sec.videoTutorial) setMediaTab('video');
        else if (sec.imagen) setMediaTab('imagen');
    };

    const IconoSeccionActiva = seccionActiva ? (ICONOS_POR_KEY[seccionActiva.iconoKey] || IconManual) : IconManual;

    const tieneVideo = Boolean(seccionActiva?.videoTutorial);
    const tieneImagen = Boolean(seccionActiva?.imagen);
    const activeMediaTab = (mediaTab === 'video' && tieneVideo)
        ? 'video'
        : (tieneImagen ? 'imagen' : (tieneVideo ? 'video' : null));

    return (
        <div className="manual-usuario-page" style={{ padding: '24px 32px', maxWidth: 1400, margin: '0 auto' }}>
            {/* ENCABEZADO PRINCIPAL */}
            <header style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: 16,
                marginBottom: 24,
                paddingBottom: 20,
                borderBottom: '1px solid var(--color-border)'
            }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
                        <div style={{
                            width: 44,
                            height: 44,
                            borderRadius: 10,
                            background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                            boxShadow: '0 4px 12px rgba(245, 158, 11, 0.25)',
                            flexShrink: 0
                        }}>
                            <IconManual style={{ width: 24, height: 24 }} />
                        </div>
                        <div>
                            <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
                                Manual de Uso, Guías y Videos Explicativos
                            </h1>
                            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>
                                Distribuidora Mix Point • Documentación actualizada con guías visuales y tutoriales narrados
                            </p>
                        </div>
                    </div>

                    {/* PÍLDORAS DE FILTRO */}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                        <button
                            type="button"
                            className={`btn btn-sm ${filtroTipo === 'todos' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setFiltroTipo('todos')}
                            style={{ fontWeight: 700 }}
                        >
                            Todos ({conteos.todos})
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${filtroTipo === 'nuevos' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setFiltroTipo('nuevos')}
                            style={{ fontWeight: 700 }}
                        >
                            ✨ Solo Novedades ({conteos.nuevos})
                        </button>
                        <button
                            type="button"
                            className={`btn btn-sm ${filtroTipo === 'video' ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => setFiltroTipo('video')}
                            style={{ fontWeight: 700 }}
                        >
                            🎬 Con Video ({conteos.video})
                        </button>
                    </div>
                </div>

                {/* BUSCADOR DE INSTRUCCIONES */}
                <div style={{ position: 'relative', width: 350, maxWidth: '100%' }}>
                    <IconBuscar style={{
                        position: 'absolute',
                        left: 12,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--color-text-muted)',
                        pointerEvents: 'none'
                    }} />
                    <input
                        type="text"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="Buscar módulo, Zonas, Materiales, Rutas, Jarvis, Push..."
                        className="form-control"
                        style={{
                            width: '100%',
                            paddingLeft: 38,
                            paddingRight: 30,
                            borderRadius: 8,
                            fontSize: 13,
                            background: 'var(--color-surface)',
                            border: '1px solid var(--color-border)'
                        }}
                    />
                    {busqueda && (
                        <button
                            type="button"
                            onClick={() => setBusqueda('')}
                            style={{
                                position: 'absolute',
                                right: 10,
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--color-text-muted)',
                                cursor: 'pointer',
                                fontSize: 14
                            }}
                        >
                            ✕
                        </button>
                    )}
                </div>
            </header>

            {/* CONTENEDOR DE DOS COLUMNAS */}
            <div className="manual-layout-grid">
                {/* COLUMNA IZQUIERDA: ÍNDICE DE SECCIONES */}
                <aside style={{
                    background: 'var(--color-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 12,
                    padding: '16px 12px',
                    position: 'sticky',
                    top: 20,
                    maxHeight: 'calc(100vh - 120px)',
                    overflowY: 'auto'
                }}>
                    <div style={{
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: 'var(--color-text-muted)',
                        padding: '4px 10px 10px 10px',
                        letterSpacing: '0.06em'
                    }}>
                        Módulos ({seccionesFiltradas.length})
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {seccionesFiltradas.length === 0 ? (
                            <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--color-text-muted)' }}>
                                No se encontraron módulos que coincidan con el filtro o búsqueda.
                            </div>
                        ) : (
                            seccionesFiltradas.map((sec) => {
                                const Icono = ICONOS_POR_KEY[sec.iconoKey] || IconManual;
                                const activo = seccionActiva?.id === sec.id;
                                return (
                                    <button
                                        key={sec.id}
                                        type="button"
                                        onClick={() => handleSeleccionarSeccion(sec)}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 8,
                                            width: '100%',
                                            padding: '10px 10px',
                                            borderRadius: 8,
                                            border: activo ? '1px solid var(--color-border-strong)' : '1px solid transparent',
                                            background: activo ? 'var(--color-primary-tint)' : 'transparent',
                                            color: 'var(--color-text)',
                                            fontWeight: activo ? 700 : 500,
                                            fontSize: 13,
                                            cursor: 'pointer',
                                            textAlign: 'left',
                                            transition: 'all 0.15s ease'
                                        }}
                                    >
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
                                            <div style={{
                                                width: 26,
                                                height: 26,
                                                borderRadius: 6,
                                                background: activo ? sec.color : 'var(--color-surface-sunken)',
                                                color: activo ? '#fff' : 'var(--color-text-muted)',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                flexShrink: 0
                                            }}>
                                                <Icono style={{ width: 14, height: 14 }} />
                                            </div>
                                            <span style={{
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap'
                                            }}>
                                                {sec.titulo}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                            {sec.videoTutorial && (
                                                <span title="Incluye video explicativo" style={{ fontSize: 11 }}>🎬</span>
                                            )}
                                            {sec.esNuevo && (
                                                <span style={{
                                                    fontSize: 9.5,
                                                    fontWeight: 800,
                                                    padding: '2px 5px',
                                                    borderRadius: 999,
                                                    background: '#F59E0B',
                                                    color: '#111827',
                                                    letterSpacing: '0.03em'
                                                }}>
                                                    NUEVO
                                                </span>
                                            )}
                                            <IconChevron style={{
                                                width: 14,
                                                height: 14,
                                                opacity: activo ? 1 : 0.35
                                            }} />
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </aside>

                {/* COLUMNA DERECHA: DETALLE COMPLETO DE LA SECCIÓN */}
                {seccionActiva ? (
                    <main style={{
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 12,
                        padding: 28,
                        boxShadow: 'var(--shadow-card)'
                    }}>
                        {/* CABECERA DE LA SECCIÓN */}
                        <div style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 16,
                            marginBottom: 22,
                            paddingBottom: 18,
                            borderBottom: '1px solid var(--color-border)'
                        }}>
                            <div style={{ flex: 1, minWidth: 240 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
                                    <div style={{
                                        width: 38,
                                        height: 38,
                                        borderRadius: 8,
                                        background: seccionActiva.color,
                                        color: '#fff',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0
                                    }}>
                                        <IconoSeccionActiva style={{ width: 20, height: 20 }} />
                                    </div>
                                    <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>
                                        {seccionActiva.titulo}
                                    </h2>
                                    {seccionActiva.esNuevo && (
                                        <span style={{
                                            fontSize: 11,
                                            fontWeight: 800,
                                            padding: '3px 9px',
                                            borderRadius: 999,
                                            background: '#FEF3C7',
                                            color: '#92400E',
                                            border: '1px solid #FDE68A'
                                        }}>
                                            ✨ ACTUALIZADO
                                        </span>
                                    )}
                                </div>
                                <p style={{ fontSize: 14, color: 'var(--color-text-muted)', margin: 0, lineHeight: 1.5 }}>
                                    {seccionActiva.resumen}
                                </p>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <Link
                                    to={seccionActiva.ruta}
                                    className="btn btn-primary btn-sm"
                                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none', fontWeight: 700 }}
                                >
                                    <span>Ir a la sección</span>
                                    <IconChevron style={{ width: 14, height: 14 }} />
                                </Link>
                                {Array.isArray(seccionActiva.rutasRelacionadas) && seccionActiva.rutasRelacionadas.map((rel) => (
                                    <Link
                                        key={rel.ruta}
                                        to={rel.ruta}
                                        className="btn btn-secondary btn-sm"
                                        style={{ textDecoration: 'none', fontWeight: 600 }}
                                    >
                                        {rel.label}
                                    </Link>
                                ))}
                            </div>
                        </div>

                        {/* BLOQUE MULTIMEDIA: VIDEO EXPLICATIVO + GUÍA VISUAL */}
                        {(tieneVideo || tieneImagen) && (
                            <section style={{ marginBottom: 24 }}>
                                <div style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    flexWrap: 'wrap',
                                    gap: 8,
                                    marginBottom: 12
                                }}>
                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                        {tieneVideo && (
                                            <button
                                                type="button"
                                                className={`btn btn-sm ${activeMediaTab === 'video' ? 'btn-primary' : 'btn-secondary'}`}
                                                onClick={() => setMediaTab('video')}
                                                style={{ fontWeight: 700 }}
                                            >
                                                🎬 Video Explicativo Interactivo
                                            </button>
                                        )}
                                        {tieneImagen && (
                                            <button
                                                type="button"
                                                className={`btn btn-sm ${activeMediaTab === 'imagen' ? 'btn-primary' : 'btn-secondary'}`}
                                                onClick={() => setMediaTab('imagen')}
                                                style={{ fontWeight: 700 }}
                                            >
                                                🖼️ Guía Visual
                                            </button>
                                        )}
                                    </div>
                                    {activeMediaTab === 'imagen' && seccionActiva.imagen && (
                                        <button
                                            type="button"
                                            className="btn btn-secondary btn-xs"
                                            onClick={() => setImagenZoom({ src: seccionActiva.imagen, titulo: seccionActiva.titulo })}
                                            style={{ fontWeight: 700 }}
                                        >
                                            🔍 Ampliar pantalla completa
                                        </button>
                                    )}
                                </div>

                                {activeMediaTab === 'video' && seccionActiva.videoTutorial && (
                                    <TutorialVideoPlayer
                                        key={seccionActiva.id}
                                        tutorial={seccionActiva.videoTutorial}
                                        accentColor={seccionActiva.color || '#f59e0b'}
                                    />
                                )}

                                {activeMediaTab === 'imagen' && seccionActiva.imagen && (
                                    <div style={{
                                        borderRadius: 12,
                                        overflow: 'hidden',
                                        border: '1px solid var(--color-border)',
                                        background: '#0F172A',
                                        position: 'relative'
                                    }}>
                                        <img
                                            src={seccionActiva.imagen}
                                            alt={`Guía visual de ${seccionActiva.titulo}`}
                                            onClick={() => setImagenZoom({ src: seccionActiva.imagen, titulo: seccionActiva.titulo })}
                                            style={{
                                                width: '100%',
                                                display: 'block',
                                                aspectRatio: '16 / 9',
                                                objectFit: 'cover',
                                                cursor: 'zoom-in'
                                            }}
                                        />
                                        <div style={{
                                            padding: '8px 14px',
                                            background: 'var(--color-surface-sunken)',
                                            borderTop: '1px solid var(--color-border)',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            fontSize: 12,
                                            color: 'var(--color-text-muted)'
                                        }}>
                                            <span>Guía ilustrada: <strong>{seccionActiva.titulo}</strong></span>
                                            <span>Hacé clic en la imagen para ampliar</span>
                                        </div>
                                    </div>
                                )}
                            </section>
                        )}

                        {/* BLOQUES DE EXPLICACIÓN DETALLADA */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                            {seccionActiva.contenido.map((bloque, idx) => (
                                <div key={idx} style={{
                                    background: 'var(--color-surface-sunken)',
                                    borderRadius: 10,
                                    padding: '18px 20px',
                                    border: '1px solid var(--color-border)'
                                }}>
                                    <h3 style={{
                                        fontSize: 16,
                                        fontWeight: 700,
                                        color: 'var(--color-primary-dark)',
                                        margin: '0 0 10px 0',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8
                                    }}>
                                        <span style={{
                                            display: 'inline-block',
                                            width: 7,
                                            height: 7,
                                            borderRadius: '50%',
                                            background: seccionActiva.color || 'var(--color-primary)'
                                        }} />
                                        {bloque.subtitulo}
                                    </h3>
                                    <div style={{
                                        fontSize: 13.5,
                                        lineHeight: 1.65,
                                        color: 'var(--color-text)',
                                        whiteSpace: 'pre-line'
                                    }}>
                                        {bloque.detalle}
                                    </div>
                                </div>
                            ))}

                            {/* RECOMENDACIONES Y CONSEJOS (TIPS) */}
                            {seccionActiva.tips && seccionActiva.tips.length > 0 && (
                                <div style={{
                                    marginTop: 6,
                                    background: 'var(--color-primary-tint)',
                                    border: '1px solid var(--color-border-strong)',
                                    borderRadius: 10,
                                    padding: '16px 20px'
                                }}>
                                    <div style={{
                                        fontSize: 12,
                                        fontWeight: 800,
                                        color: 'var(--color-primary-dark)',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.06em',
                                        marginBottom: 8,
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6
                                    }}>
                                        💡 Buenas Prácticas y Consejos Clave
                                    </div>
                                    <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: 'var(--color-text)' }}>
                                        {seccionActiva.tips.map((tip, i) => (
                                            <li key={i} style={{ marginBottom: 4 }}>
                                                {tip}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {/* ATAJOS Y ASISTENCIA */}
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 12,
                                marginTop: 12,
                                paddingTop: 16,
                                borderTop: '1px solid var(--color-border)',
                                fontSize: 12,
                                color: 'var(--color-text-muted)'
                            }}>
                                <div>
                                    ¿Dudas operativas? Consultá por texto o voz con <strong>J.A.R.V.I.S. 2.0</strong> en la esquina inferior.
                                </div>
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <span className="badge badge-neutral">Ruta: {seccionActiva.ruta}</span>
                                </div>
                            </div>
                        </div>
                    </main>
                ) : (
                    <main style={{
                        background: 'var(--color-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 12,
                        padding: 40,
                        textAlign: 'center'
                    }}>
                        <p style={{ fontWeight: 700, marginBottom: 8 }}>No hay resultados para ese filtro.</p>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                                setFiltroTipo('todos');
                                setBusqueda('');
                            }}
                        >
                            Mostrar todos los módulos
                        </button>
                    </main>
                )}
            </div>

            {/* LIGHTBOX PANTALLA COMPLETA PARA GUÍAS VISUALES */}
            {imagenZoom && (
                <div
                    onClick={() => setImagenZoom(null)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        background: 'rgba(11, 17, 32, 0.88)',
                        backdropFilter: 'blur(4px)',
                        zIndex: 3000,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 20
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            maxWidth: 1120,
                            width: '100%',
                            background: '#0F172A',
                            borderRadius: 12,
                            overflow: 'hidden',
                            border: '1px solid rgba(255,255,255,0.18)',
                            boxShadow: '0 18px 48px rgba(0,0,0,0.6)'
                        }}
                    >
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '10px 16px',
                            background: '#1E293B',
                            color: '#F8FAFC'
                        }}>
                            <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                                🖼️ Guía Visual — {imagenZoom.titulo}
                            </span>
                            <button
                                type="button"
                                className="btn btn-xs btn-secondary"
                                onClick={() => setImagenZoom(null)}
                            >
                                ✕ Cerrar
                            </button>
                        </div>
                        <img
                            src={imagenZoom.src}
                            alt={imagenZoom.titulo}
                            style={{ width: '100%', maxHeight: '82vh', objectFit: 'contain', display: 'block', background: '#0B1120' }}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
