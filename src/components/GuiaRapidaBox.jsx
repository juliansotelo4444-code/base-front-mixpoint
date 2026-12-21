import { useState } from 'react';

export default function GuiaRapidaBox({
    storageKey,
    titulo = '¿Cómo se usa esta pantalla?',
    resumen = '',
    pasos = [],
    defaultOpen = true
}) {
    const lsKey = storageKey ? `mixpoint_guia_${storageKey}` : '';
    const [abierta, setAbierta] = useState(() => {
        if (!lsKey) return defaultOpen;
        try {
            const raw = localStorage.getItem(lsKey);
            if (raw === '0') return false;
            if (raw === '1') return true;
        } catch {
            // ignorar restricciones de almacenamiento
        }
        return defaultOpen;
    });

    const toggle = () => {
        setAbierta((prev) => {
            const next = !prev;
            if (lsKey) {
                try {
                    localStorage.setItem(lsKey, next ? '1' : '0');
                } catch {
                    // ignorar
                }
            }
            return next;
        });
    };

    return (
        <div
            style={{
                borderRadius: 12,
                background: '#F0FDF4',
                border: '1px solid #BBF7D0',
                color: '#14532D',
                overflow: 'hidden'
            }}
        >
            <button
                type="button"
                onClick={toggle}
                style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 13px',
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#14532D',
                    textAlign: 'left'
                }}
            >
                <span style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>💡</span>
                    <span>{titulo}</span>
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: '#166534' }}>
                    {abierta ? 'Ocultar guía ▲' : 'Ver cómo se usa ▼'}
                </span>
            </button>

            {abierta && (
                <div style={{ padding: '0 13px 12px 13px', fontSize: 13, lineHeight: 1.48 }}>
                    {resumen && (
                        <p style={{ margin: '0 0 8px 0', color: '#166534' }}>
                            {resumen}
                        </p>
                    )}
                    {Array.isArray(pasos) && pasos.length > 0 && (
                        <div style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                            gap: 8
                        }}>
                            {pasos.map((paso, idx) => {
                                const isObj = paso && typeof paso === 'object';
                                return (
                                    <div
                                        key={idx}
                                        style={{
                                            background: '#FFFFFF',
                                            border: '1px solid #DCFCE7',
                                            borderRadius: 9,
                                            padding: '8px 10px',
                                            color: '#14532D'
                                        }}
                                    >
                                        {isObj ? (
                                            <>
                                                <div style={{ fontWeight: 800, fontSize: 12.5, marginBottom: 2 }}>
                                                    {paso.titulo}
                                                </div>
                                                <div style={{ fontSize: 12, color: '#166534' }}>
                                                    {paso.texto}
                                                </div>
                                            </>
                                        ) : (
                                            <div style={{ fontSize: 12.2, color: '#166534' }}>
                                                {paso}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
