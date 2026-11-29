import { useEffect, useState } from 'react';
import { getNombreMesActual } from '../utils/fechas';

const fmtMoney = (n) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

const MILESTONES = [
    { pct: 25, label: '$3,75M' },
    { pct: 50, label: '$7,5M' },
    { pct: 75, label: '$11,25M' },
    { pct: 100, label: '$15M 🏆' }
];

export default function ObjetivoVentasCard({
    ventasActuales = 0,
    cantidadRemitos = 0,
    objetivo = 15000000,
    isTactical = false
}) {
    const targetMonto = Math.max(0, Number(ventasActuales) || 0);
    const targetPct = objetivo > 0 ? (targetMonto / objetivo) * 100 : 0;
    const clampedPct = Math.min(100, Math.max(0, targetPct));
    const cumplido = targetMonto >= objetivo;
    const faltante = Math.max(0, objetivo - targetMonto);

    const [displayMonto, setDisplayMonto] = useState(0);
    const [displayPct, setDisplayPct] = useState(0);
    const [barWidth, setBarWidth] = useState(0);

    // Días restantes del mes actual (hora local)
    const hoy = new Date();
    const ultimoDiaMes = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
    const diasRestantes = Math.max(1, ultimoDiaMes - hoy.getDate() + 1);
    const ritmoDiario = faltante > 0 ? Math.ceil(faltante / diasRestantes) : 0;

    useEffect(() => {
        let rafId = null;
        const duration = 1150;
        const start = performance.now();

        const animar = (now) => {
            const elapsed = now - start;
            const progress = Math.min(1, elapsed / duration);
            // Ease-out cubic
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayMonto(Math.round(targetMonto * eased));
            setDisplayPct(Number((targetPct * eased).toFixed(1)));
            if (progress < 1) {
                rafId = requestAnimationFrame(animar);
            }
        };

        const barTimer = setTimeout(() => {
            setBarWidth(clampedPct);
        }, 80);

        rafId = requestAnimationFrame(animar);

        return () => {
            clearTimeout(barTimer);
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, [targetMonto, targetPct, clampedPct]);

    const barGradient = cumplido
        ? 'linear-gradient(90deg, #059669 0%, #10B981 50%, #34D399 100%)'
        : isTactical
            ? 'linear-gradient(90deg, #F59E0B 0%, #FF9800 55%, #00E676 100%)'
            : 'linear-gradient(90deg, #1A382B 0%, #3F6212 50%, #10B981 100%)';

    return (
        <div
            className={`card card-pad card-hover-gold ${isTactical ? 'tactical-hud-card' : ''}`}
            style={{
                background: isTactical
                    ? 'linear-gradient(135deg, rgba(15, 23, 42, 0.96) 0%, rgba(30, 41, 59, 0.92) 100%)'
                    : cumplido
                        ? 'linear-gradient(135deg, #ECFDF5 0%, #FFFFFF 60%, #FEF9C3 100%)'
                        : 'linear-gradient(135deg, #FAF9F4 0%, #FFFFFF 55%, #F0FDF4 100%)',
                border: isTactical
                    ? '1.5px solid rgba(255, 152, 0, 0.45)'
                    : cumplido
                        ? '2px solid #10B981'
                        : '1.5px solid var(--color-border-strong)',
                position: 'relative',
                overflow: 'hidden'
            }}
        >
            <style>{`
                @keyframes mpGoalShimmer {
                    0% { transform: translateX(-100%); }
                    100% { transform: translateX(250%); }
                }
                @keyframes mpGoalPulse {
                    0%, 100% { transform: translate(-50%, -50%) scale(1); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.55); }
                    50% { transform: translate(-50%, -50%) scale(1.12); box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
                }
            `}</style>

            {/* CABECERA DEL OBJETIVO */}
            <div className="spread" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 22 }}>{cumplido ? '🏆' : '🎯'}</span>
                        <h3 style={{
                            fontSize: 16.5,
                            fontWeight: 800,
                            margin: 0,
                            color: isTactical ? '#FF9800' : 'var(--color-primary-dark)'
                        }}>
                            Objetivo Mensual de Ventas · {getNombreMesActual()}
                        </h3>
                        <span style={{
                            padding: '3px 10px',
                            borderRadius: 20,
                            fontSize: 12,
                            fontWeight: 800,
                            background: cumplido
                                ? '#10B981'
                                : isTactical ? 'rgba(255, 152, 0, 0.2)' : '#DCFCE7',
                            color: cumplido
                                ? '#FFFFFF'
                                : isTactical ? '#FF9800' : '#166534',
                            border: isTactical ? '1px solid #FF9800' : '1px solid #86EFAC'
                        }}>
                            Meta: {fmtMoney(objetivo)}
                        </span>
                    </div>
                    <p className="text-xs muted" style={{ margin: '4px 0 0', color: isTactical ? '#94A3B8' : undefined }}>
                        {cumplido
                            ? `¡Felicitaciones! Superaste el objetivo mensual de ${fmtMoney(objetivo)} con ${cantidadRemitos} remitos válidos.`
                            : `Faltan ${fmtMoney(faltante)} para alcanzar la meta · Ritmo sugerido: ${fmtMoney(ritmoDiario)}/día (${diasRestantes} día${diasRestantes === 1 ? '' : 's'} restante${diasRestantes === 1 ? '' : 's'})`}
                    </p>
                </div>

                {/* CONTADOR ANIMADO */}
                <div style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 10 }}>
                        <span className="mono" style={{
                            fontSize: 28,
                            fontWeight: 900,
                            lineHeight: 1.1,
                            color: isTactical ? '#F8FAFC' : (cumplido ? '#047857' : 'var(--color-text)')
                        }}>
                            {fmtMoney(displayMonto)}
                        </span>
                        <span className="mono" style={{
                            fontSize: 16,
                            fontWeight: 800,
                            padding: '2px 9px',
                            borderRadius: 8,
                            background: cumplido ? '#059669' : (isTactical ? 'rgba(0, 230, 118, 0.16)' : '#1A382B'),
                            color: cumplido ? '#FFFFFF' : (isTactical ? '#00E676' : '#FFFFFF')
                        }}>
                            {displayPct.toFixed(1)}%
                        </span>
                    </div>
                    <div className="text-xs muted mono" style={{ marginTop: 2, color: isTactical ? '#94A3B8' : undefined }}>
                        de {fmtMoney(objetivo)} ({cantidadRemitos} remitos válidos)
                    </div>
                </div>
            </div>

            {/* BARRA DE PROGRESO ANIMADA CON SHIMMER */}
            <div style={{ position: 'relative', paddingTop: 6, paddingBottom: 4 }}>
                <div style={{
                    position: 'relative',
                    height: 22,
                    borderRadius: 999,
                    background: isTactical ? 'rgba(15, 23, 42, 0.9)' : '#E5E7EB',
                    border: isTactical ? '1px solid rgba(255, 152, 0, 0.3)' : '1px solid #D1D5DB',
                    overflow: 'hidden',
                    boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.08)'
                }}>
                    {/* Relleno animado */}
                    <div style={{
                        height: '100%',
                        width: `${barWidth}%`,
                        borderRadius: 999,
                        background: barGradient,
                        transition: 'width 1.2s cubic-bezier(0.22, 1, 0.36, 1)',
                        position: 'relative',
                        overflow: 'hidden'
                    }}>
                        {/* Efecto de brillo deslizante */}
                        <div style={{
                            position: 'absolute',
                            inset: 0,
                            width: '45%',
                            background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
                            animation: 'mpGoalShimmer 2.4s ease-in-out infinite'
                        }} />
                    </div>

                    {/* Marcas internas de 25%, 50%, 75% */}
                    {[25, 50, 75].map((m) => (
                        <div
                            key={m}
                            style={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: `${m}%`,
                                width: 1.5,
                                background: isTactical ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.65)',
                                pointerEvents: 'none'
                            }}
                        />
                    ))}
                </div>

                {/* Indicador pulsante en la punta del progreso */}
                {barWidth > 2 && (
                    <div
                        style={{
                            position: 'absolute',
                            top: 17,
                            left: `${Math.min(98.5, Math.max(2, barWidth))}%`,
                            width: 26,
                            height: 26,
                            borderRadius: '50%',
                            background: cumplido ? '#059669' : '#10B981',
                            border: '2.5px solid #FFFFFF',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            transition: 'left 1.2s cubic-bezier(0.22, 1, 0.36, 1)',
                            animation: 'mpGoalPulse 2.2s infinite',
                            pointerEvents: 'none',
                            zIndex: 2
                        }}
                    >
                        {cumplido ? '🏆' : '🚀'}
                    </div>
                )}
            </div>

            {/* HITOS DE ESCALA */}
            <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 8,
                fontSize: 11.5,
                fontWeight: 700,
                color: isTactical ? '#94A3B8' : 'var(--color-text-muted)'
            }}>
                <span className="mono">$0</span>
                {MILESTONES.map((m) => {
                    const alcanzado = targetPct >= m.pct;
                    return (
                        <span
                            key={m.pct}
                            className="mono"
                            style={{
                                color: alcanzado
                                    ? (isTactical ? '#00E676' : '#059669')
                                    : (isTactical ? '#64748B' : 'var(--color-text-muted)'),
                                fontWeight: alcanzado ? 800 : 600
                            }}
                        >
                            {alcanzado ? '✓ ' : ''}{m.label}
                        </span>
                    );
                })}
            </div>
        </div>
    );
}
