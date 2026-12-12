import { useState, useEffect, useMemo, useRef, useCallback } from 'react';

function fmtTimecode(seg) {
    const total = Math.max(0, Math.round(Number(seg) || 0));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Reproductor de video explicativo para el Manual de Uso.
 * - Si `tutorial.videoUrl` está definido, usa un `<video controls>` nativo.
 * - De lo contrario, ejecuta el motor interactivo multi-escena con zoom animado,
 *   marcador visual de foco, subtítulos sincronizados y narración por voz en español.
 */
export default function TutorialVideoPlayer({ tutorial, accentColor = '#f59e0b' }) {
    const [reproduciendo, setReproduciendo] = useState(false);
    const [tiempoActual, setTiempoActual] = useState(0);
    const [velocidad, setVelocidad] = useState(1);
    const [vozActiva, setVozActiva] = useState(true);
    const barraRef = useRef(null);
    const ultimaEscenaHabladaRef = useRef(null);

    const escenasMeta = useMemo(() => {
        const raw = Array.isArray(tutorial?.escenas) ? tutorial.escenas : [];
        let acum = 0;
        const list = raw.map((esc, idx) => {
            const dur = Math.max(3, Number(esc.duracionSeg) || 6);
            const item = {
                ...esc,
                idx,
                duracionSeg: dur,
                inicioSeg: acum,
                finSeg: acum + dur
            };
            acum += dur;
            return item;
        });
        const total = acum > 0 ? acum : Math.max(1, Number(tutorial?.duracionTotalSeg) || 24);
        return { list, total };
    }, [tutorial]);

    const { list: escenas, total: duracionTotal } = escenasMeta;

    const sceneIndex = useMemo(() => {
        if (escenas.length === 0) return 0;
        const found = escenas.findIndex((e) => tiempoActual < e.finSeg);
        return found >= 0 ? found : escenas.length - 1;
    }, [escenas, tiempoActual]);

    const escenaActual = escenas[sceneIndex] || null;

    const detenerVoz = useCallback(() => {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {
                // Ignorar si el navegador restringe speechSynthesis
            }
        }
    }, []);

    const narrarEscena = useCallback((escena, rateVal) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window) || !escena?.narracion) return;
        try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(escena.narracion);
            utter.lang = 'es-AR';
            utter.rate = rateVal;
            const voices = window.speechSynthesis.getVoices?.() || [];
            const vozEs = voices.find((v) => /es-AR/i.test(v.lang)) || voices.find((v) => /^es/i.test(v.lang));
            if (vozEs) utter.voice = vozEs;
            window.speechSynthesis.speak(utter);
        } catch {
            // Silencioso en dispositivos sin TTS
        }
    }, []);

    // Reset al cambiar de tutorial / sección
    useEffect(() => {
        setReproduciendo(false);
        setTiempoActual(0);
        ultimaEscenaHabladaRef.current = null;
        detenerVoz();
        return () => detenerVoz();
    }, [tutorial?.titulo, detenerVoz]);

    // Reloj de reproducción
    useEffect(() => {
        if (!reproduciendo || !escenaActual) return;
        const interval = setInterval(() => {
            setTiempoActual((prev) => {
                const next = prev + 0.1 * velocidad;
                if (next >= duracionTotal) {
                    setReproduciendo(false);
                    detenerVoz();
                    return duracionTotal;
                }
                return next;
            });
        }, 100);
        return () => clearInterval(interval);
    }, [reproduciendo, velocidad, duracionTotal, escenaActual, detenerVoz]);

    // Sincronizar narración con la escena activa
    useEffect(() => {
        if (!reproduciendo || !vozActiva || !escenaActual) {
            detenerVoz();
            if (!reproduciendo) ultimaEscenaHabladaRef.current = null;
            return;
        }
        const clave = `${tutorial?.titulo || ''}-${sceneIndex}-${velocidad}`;
        if (ultimaEscenaHabladaRef.current !== clave) {
            ultimaEscenaHabladaRef.current = clave;
            narrarEscena(escenaActual, velocidad);
        }
    }, [reproduciendo, vozActiva, sceneIndex, velocidad, escenaActual, tutorial?.titulo, narrarEscena, detenerVoz]);

    if (!tutorial) return null;

    // Soporte nativo si hay video real MP4 / WebM
    if (tutorial.videoUrl) {
        return (
            <div style={{
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid var(--color-border)',
                background: '#0B1120'
            }}>
                <video
                    src={tutorial.videoUrl}
                    poster={tutorial.imagen || undefined}
                    controls
                    preload="metadata"
                    style={{ width: '100%', display: 'block', aspectRatio: '16 / 9', background: '#000' }}
                />
                {tutorial.titulo && (
                    <div style={{ padding: '10px 14px', fontSize: 13, fontWeight: 700, color: '#F8FAFC' }}>
                        🎬 {tutorial.titulo}
                    </div>
                )}
            </div>
        );
    }

    const focusX = Number(escenaActual?.focus?.x ?? 50);
    const focusY = Number(escenaActual?.focus?.y ?? 50);
    const focusScale = reproduciendo || tiempoActual > 0 ? Number(escenaActual?.focus?.scale ?? 1.2) : 1;
    const progresoPct = duracionTotal > 0 ? Math.min(100, (tiempoActual / duracionTotal) * 100) : 0;
    const finalizado = tiempoActual >= duracionTotal - 0.05;

    const handlePlayPause = () => {
        if (finalizado) {
            setTiempoActual(0);
            ultimaEscenaHabladaRef.current = null;
            setReproduciendo(true);
            return;
        }
        setReproduciendo((prev) => !prev);
    };

    const handleReiniciar = () => {
        detenerVoz();
        ultimaEscenaHabladaRef.current = null;
        setTiempoActual(0);
        setReproduciendo(true);
    };

    const irAEscena = (idxTarget) => {
        if (idxTarget < 0 || idxTarget >= escenas.length) return;
        detenerVoz();
        ultimaEscenaHabladaRef.current = null;
        setTiempoActual(escenas[idxTarget].inicioSeg);
        setReproduciendo(true);
    };

    const handleClickTimeline = (e) => {
        if (!barraRef.current || duracionTotal <= 0) return;
        const rect = barraRef.current.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        detenerVoz();
        ultimaEscenaHabladaRef.current = null;
        setTiempoActual(ratio * duracionTotal);
    };

    const handleCiclarVelocidad = () => {
        const opciones = [0.75, 1, 1.25];
        const idx = opciones.indexOf(velocidad);
        setVelocidad(opciones[(idx + 1) % opciones.length]);
    };

    return (
        <div style={{
            borderRadius: 12,
            overflow: 'hidden',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            background: '#0B1120',
            color: '#F8FAFC',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)'
        }}>
            {/* VIEWPORT 16:9 */}
            <div
                onClick={handlePlayPause}
                style={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '16 / 9',
                    overflow: 'hidden',
                    background: '#0F172A',
                    cursor: 'pointer'
                }}
            >
                {tutorial.imagen ? (
                    <img
                        src={tutorial.imagen}
                        alt={tutorial.titulo}
                        style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            transformOrigin: `${focusX}% ${focusY}%`,
                            transform: `scale(${focusScale})`,
                            transition: 'transform 1.1s cubic-bezier(0.22, 1, 0.36, 1), transform-origin 0.9s ease',
                            filter: !reproduciendo && tiempoActual === 0 ? 'brightness(0.82)' : 'brightness(0.96)'
                        }}
                    />
                ) : (
                    <div style={{
                        width: '100%',
                        height: '100%',
                        background: 'radial-gradient(circle at top left, #1A382B, #0B1120)'
                    }} />
                )}

                {/* GRADIENTE SUPERIOR E INFERIOR PARA LEGIBILIDAD */}
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'linear-gradient(180deg, rgba(11,17,32,0.72) 0%, rgba(11,17,32,0.05) 35%, rgba(11,17,32,0.12) 60%, rgba(11,17,32,0.92) 100%)',
                    pointerEvents: 'none'
                }} />

                {/* MARCADOR DE FOCO ANIMADO */}
                {escenaActual && (reproduciendo || tiempoActual > 0) && (
                    <div
                        style={{
                            position: 'absolute',
                            left: `${focusX}%`,
                            top: `${focusY}%`,
                            transform: 'translate(-50%, -50%)',
                            pointerEvents: 'none',
                            transition: 'left 0.8s ease, top 0.8s ease'
                        }}
                    >
                        <svg width="56" height="56" viewBox="0 0 56 56">
                            <circle cx="28" cy="28" r="14" fill="none" stroke={accentColor} strokeWidth="2.5">
                                <animate attributeName="r" values="10;24;10" dur="1.8s" repeatCount="indefinite" />
                                <animate attributeName="opacity" values="0.95;0.15;0.95" dur="1.8s" repeatCount="indefinite" />
                            </circle>
                            <circle cx="28" cy="28" r="6" fill={accentColor} stroke="#0B1120" strokeWidth="2" />
                        </svg>
                    </div>
                )}

                {/* BADGE SUPERIOR DE ESCENA */}
                <div style={{
                    position: 'absolute',
                    top: 12,
                    left: 12,
                    right: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    pointerEvents: 'none'
                }}>
                    <div style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        background: 'rgba(15, 23, 42, 0.85)',
                        backdropFilter: 'blur(6px)',
                        border: `1px solid ${accentColor}`,
                        borderRadius: 999,
                        padding: '4px 12px',
                        fontSize: 11.5,
                        fontWeight: 800
                    }}>
                        <span style={{ color: accentColor }}>
                            {escenaActual?.badge || `Paso ${sceneIndex + 1} de ${escenas.length}`}
                        </span>
                        <span style={{ opacity: 0.5 }}>•</span>
                        <span style={{ color: '#F8FAFC' }}>{tutorial.titulo}</span>
                    </div>

                    <span style={{
                        background: 'rgba(15, 23, 42, 0.82)',
                        borderRadius: 6,
                        padding: '3px 8px',
                        fontSize: 11,
                        fontWeight: 700,
                        fontFamily: 'IBM Plex Mono, monospace',
                        color: '#E2E8F0'
                    }}>
                        {fmtTimecode(tiempoActual)} / {fmtTimecode(duracionTotal)}
                    </span>
                </div>

                {/* BOTÓN CENTRAL GRANDE AL INICIO O AL TERMINAR */}
                {(!reproduciendo && (tiempoActual === 0 || finalizado)) && (
                    <div style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        pointerEvents: 'none'
                    }}>
                        <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 10,
                            padding: '12px 22px',
                            borderRadius: 999,
                            background: accentColor,
                            color: '#0F172A',
                            fontWeight: 900,
                            fontSize: 14,
                            boxShadow: '0 8px 28px rgba(0,0,0,0.45)'
                        }}>
                            <span>{finalizado ? '↺' : '▶'}</span>
                            <span>{finalizado ? 'Ver tutorial de nuevo' : 'Reproducir video explicativo'}</span>
                        </div>
                    </div>
                )}

                {/* BARRA DE SUBTÍTULOS */}
                {escenaActual && (
                    <div style={{
                        position: 'absolute',
                        left: 14,
                        right: 14,
                        bottom: 12,
                        background: 'rgba(11, 17, 32, 0.84)',
                        backdropFilter: 'blur(6px)',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        borderRadius: 10,
                        padding: '10px 14px',
                        pointerEvents: 'none'
                    }}>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: accentColor, marginBottom: 2 }}>
                            {escenaActual.titulo}
                        </div>
                        <div style={{ fontSize: 12.5, lineHeight: 1.45, color: '#F1F5F9' }}>
                            {escenaActual.subtitulo || escenaActual.narracion}
                        </div>
                    </div>
                )}
            </div>

            {/* BARRA DE TIMELINE Y CONTROLES */}
            <div style={{ padding: '10px 14px 12px', background: '#0F172A', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                {/* LÍNEA DE TIEMPO CLICABLE CON MARCADORES DE ESCENA */}
                <div
                    ref={barraRef}
                    onClick={handleClickTimeline}
                    title="Hacé clic en cualquier punto para adelantar o retroceder"
                    style={{
                        position: 'relative',
                        height: 8,
                        borderRadius: 999,
                        background: 'rgba(148, 163, 184, 0.25)',
                        cursor: 'pointer',
                        marginBottom: 10,
                        overflow: 'hidden'
                    }}
                >
                    <div style={{
                        width: `${progresoPct}%`,
                        height: '100%',
                        background: accentColor,
                        borderRadius: 999,
                        transition: 'width 0.1s linear'
                    }} />
                    {escenas.slice(1).map((esc) => {
                        const offsetPct = duracionTotal > 0 ? (esc.inicioSeg / duracionTotal) * 100 : 0;
                        return (
                            <span
                                key={esc.idx}
                                style={{
                                    position: 'absolute',
                                    top: 0,
                                    bottom: 0,
                                    left: `${offsetPct}%`,
                                    width: 2,
                                    background: '#0B1120'
                                }}
                            />
                        );
                    })}
                </div>

                {/* CONTROLES */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                            type="button"
                            onClick={handlePlayPause}
                            style={{
                                padding: '5px 12px',
                                borderRadius: 7,
                                border: 'none',
                                background: accentColor,
                                color: '#0F172A',
                                fontWeight: 800,
                                fontSize: 12,
                                cursor: 'pointer'
                            }}
                        >
                            {reproduciendo ? '⏸ Pausar' : (finalizado ? '↺ Repetir' : '▶ Reproducir')}
                        </button>
                        <button
                            type="button"
                            onClick={handleReiniciar}
                            title="Reiniciar desde el principio"
                            style={{
                                padding: '5px 9px',
                                borderRadius: 7,
                                border: '1px solid rgba(255,255,255,0.16)',
                                background: 'rgba(255,255,255,0.06)',
                                color: '#E2E8F0',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            ↺
                        </button>
                        <button
                            type="button"
                            disabled={sceneIndex <= 0}
                            onClick={() => irAEscena(sceneIndex - 1)}
                            title="Escena anterior"
                            style={{
                                padding: '5px 9px',
                                borderRadius: 7,
                                border: '1px solid rgba(255,255,255,0.16)',
                                background: 'rgba(255,255,255,0.06)',
                                color: sceneIndex <= 0 ? '#64748B' : '#E2E8F0',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: sceneIndex <= 0 ? 'not-allowed' : 'pointer'
                            }}
                        >
                            ⏮
                        </button>
                        <button
                            type="button"
                            disabled={sceneIndex >= escenas.length - 1}
                            onClick={() => irAEscena(sceneIndex + 1)}
                            title="Escena siguiente"
                            style={{
                                padding: '5px 9px',
                                borderRadius: 7,
                                border: '1px solid rgba(255,255,255,0.16)',
                                background: 'rgba(255,255,255,0.06)',
                                color: sceneIndex >= escenas.length - 1 ? '#64748B' : '#E2E8F0',
                                fontSize: 12,
                                fontWeight: 700,
                                cursor: sceneIndex >= escenas.length - 1 ? 'not-allowed' : 'pointer'
                            }}
                        >
                            ⏭
                        </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <button
                            type="button"
                            onClick={handleCiclarVelocidad}
                            title="Cambiar velocidad de reproducción"
                            style={{
                                padding: '5px 10px',
                                borderRadius: 7,
                                border: '1px solid rgba(255,255,255,0.16)',
                                background: 'rgba(255,255,255,0.06)',
                                color: '#E2E8F0',
                                fontSize: 11.5,
                                fontWeight: 700,
                                fontFamily: 'IBM Plex Mono, monospace',
                                cursor: 'pointer'
                            }}
                        >
                            {velocidad}x
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setVozActiva((v) => {
                                    if (v) detenerVoz();
                                    return !v;
                                });
                            }}
                            style={{
                                padding: '5px 10px',
                                borderRadius: 7,
                                border: `1px solid ${vozActiva ? '#10B981' : 'rgba(255,255,255,0.16)'}`,
                                background: vozActiva ? 'rgba(16, 185, 129, 0.18)' : 'rgba(255,255,255,0.06)',
                                color: vozActiva ? '#6EE7B7' : '#94A3B8',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            {vozActiva ? '🔊 Voz ES' : '🔇 Mudo'}
                        </button>
                    </div>
                </div>

                {/* PÍLDORAS DE CAPÍTULOS / ESCENAS */}
                {escenas.length > 1 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                        {escenas.map((esc) => {
                            const activa = esc.idx === sceneIndex;
                            return (
                                <button
                                    key={esc.idx}
                                    type="button"
                                    onClick={() => irAEscena(esc.idx)}
                                    style={{
                                        padding: '4px 10px',
                                        borderRadius: 999,
                                        fontSize: 11.5,
                                        fontWeight: activa ? 800 : 600,
                                        cursor: 'pointer',
                                        border: activa ? `1px solid ${accentColor}` : '1px solid rgba(255,255,255,0.12)',
                                        background: activa ? 'rgba(245, 158, 11, 0.18)' : 'rgba(255,255,255,0.04)',
                                        color: activa ? accentColor : '#CBD5E1'
                                    }}
                                >
                                    {esc.idx + 1}. {esc.titulo}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
