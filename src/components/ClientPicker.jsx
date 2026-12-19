import { useState, useRef, useEffect, useMemo } from 'react';
import { IconBuscar } from './Icons';

const fmtMoney = (n) => new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0
}).format(n || 0);

const LISTA_CORTA = {
    kg: '1kg',
    cincoKg: '5kg',
    diezKg: '10kg',
    veinticincoKg: '25kg',
    treintaKg: '30kg',
    general: 'General'
};

function sinAcentos(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export default function ClientPicker({ clientes = [], value, onChange, placeholder = 'Buscar y seleccionar cliente…' }) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [activeIdx, setActiveIdx] = useState(0);
    const containerRef = useRef(null);
    const activeItemRef = useRef(null);

    const selectedCliente = useMemo(
        () => (clientes || []).find((c) => Number(c.id) === Number(value)) || null,
        [clientes, value]
    );

    useEffect(() => {
        function handleClickOutside(e) {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const searchNorm = useMemo(() => sinAcentos(search), [search]);

    const filtered = useMemo(() => {
        if (!searchNorm) return clientes || [];
        return (clientes || []).filter((c) => (
            sinAcentos(c.razon_social).includes(searchNorm) ||
            sinAcentos(c.cuit).includes(searchNorm) ||
            sinAcentos(c.localidad).includes(searchNorm) ||
            sinAcentos(c.telefono).includes(searchNorm) ||
            sinAcentos(c.direccion).includes(searchNorm)
        ));
    }, [clientes, searchNorm]);

    useEffect(() => {
        setActiveIdx(0);
    }, [searchNorm, open]);

    useEffect(() => {
        if (open && activeItemRef.current) {
            activeItemRef.current.scrollIntoView({ block: 'nearest' });
        }
    }, [activeIdx, open]);

    // Capturar Escape antes de que Modal.jsx lo escuche en bubble phase
    useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [open]);

    function select(c) {
        onChange(c.id, c);
        setOpen(false);
        setSearch('');
    }

    function handleInputKeyDown(e) {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (filtered.length > 0) setActiveIdx((prev) => (prev + 1) % filtered.length);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (filtered.length > 0) setActiveIdx((prev) => (prev - 1 + filtered.length) % filtered.length);
        } else if (e.key === 'Enter') {
            if (filtered[activeIdx]) {
                e.preventDefault();
                e.stopPropagation();
                select(filtered[activeIdx]);
            }
        }
    }

    return (
        <div ref={containerRef} style={{ position: 'relative', width: '100%' }}>
            <div
                onClick={() => setOpen((prev) => !prev)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpen((prev) => !prev);
                    }
                }}
                tabIndex={0}
                role="combobox"
                aria-expanded={open}
                style={{
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--color-border-strong)',
                    background: 'var(--color-surface)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 38,
                    fontSize: 13.5,
                    gap: 8
                }}
            >
                {selectedCliente ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
                        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {selectedCliente.razon_social}
                        </span>
                        <span className="muted text-xs">
                            ({selectedCliente.condicion_iva || 'CF'})
                        </span>
                        {selectedCliente.lista_precio && (
                            <span className="badge badge-neutral" style={{ fontSize: 10.5, padding: '1px 6px' }}>
                                Lista {LISTA_CORTA[selectedCliente.lista_precio] || selectedCliente.lista_precio}
                            </span>
                        )}
                        {Number(selectedCliente.saldo_cuenta) > 0 && (
                            <span className="badge badge-warning mono" style={{ fontSize: 10.5, padding: '1px 6px' }}>
                                Debe {fmtMoney(selectedCliente.saldo_cuenta)}
                            </span>
                        )}
                    </div>
                ) : (
                    <span className="muted">{placeholder}</span>
                )}
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)', flexShrink: 0 }}>▾</span>
            </div>

            {open && (
                <div className="product-picker-dropdown">
                    <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <IconBuscar style={{ color: 'var(--color-text-muted)', flexShrink: 0, width: 14, height: 14 }} />
                        <input
                            autoFocus
                            placeholder="Buscar por nombre, CUIT, localidad o teléfono…"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            onKeyDown={handleInputKeyDown}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                                width: '100%',
                                border: 'none',
                                outline: 'none',
                                fontSize: 13,
                                background: 'transparent'
                            }}
                        />
                        {search && (
                            <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setSearch(''); }}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--color-text-muted)' }}
                            >
                                ✕
                            </button>
                        )}
                    </div>
                    <div style={{ maxHeight: 250, overflowY: 'auto' }}>
                        {filtered.length === 0 ? (
                            <div style={{ padding: '12px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 12.5 }}>
                                No se encontraron clientes que coincidan.
                            </div>
                        ) : (
                            filtered.slice(0, 80).map((c, idx) => {
                                const isSelected = selectedCliente && Number(selectedCliente.id) === Number(c.id);
                                const isHighlighted = idx === activeIdx;
                                const saldo = Number(c.saldo_cuenta) || 0;
                                const limite = Number(c.limite_credito) || 0;
                                const supera = limite > 0 && saldo > limite;
                                return (
                                    <div
                                        key={c.id}
                                        ref={isHighlighted ? activeItemRef : null}
                                        className={`product-picker-item ${isSelected || isHighlighted ? 'selected' : ''}`}
                                        onMouseEnter={() => setActiveIdx(idx)}
                                        onClick={() => select(c)}
                                    >
                                        <div style={{ minWidth: 0, flex: 1, paddingRight: 8 }}>
                                            <div style={{ fontWeight: isSelected ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                {c.razon_social}
                                            </div>
                                            <div className="row gap-xs" style={{ marginTop: 2, fontSize: 11, color: 'var(--color-text-muted)', flexWrap: 'wrap' }}>
                                                {c.localidad && <span>📍 {c.localidad}</span>}
                                                {c.telefono && <span className="mono">📞 {c.telefono}</span>}
                                                {c.cuit && <span className="mono">CUIT {c.cuit}</span>}
                                            </div>
                                        </div>
                                        <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                                            <span className="badge badge-neutral" style={{ fontSize: 10, padding: '1px 6px' }}>
                                                {LISTA_CORTA[c.lista_precio] || c.lista_precio || 'General'}
                                            </span>
                                            {saldo > 0 && (
                                                <span
                                                    className={`badge mono ${supera ? 'badge-danger' : 'badge-warning'}`}
                                                    style={{ fontSize: 10, padding: '1px 6px', fontWeight: 700 }}
                                                >
                                                    Debe {fmtMoney(saldo)}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
