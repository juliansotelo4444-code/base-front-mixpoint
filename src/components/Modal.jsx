import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

const modalStack = [];

export default function Modal({ title, onClose, children, width }) {
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const token = Symbol('modal');
        modalStack.push(token);

        const handleKeyDown = (e) => {
            if (e.key === 'Escape' && modalStack[modalStack.length - 1] === token) {
                e.stopPropagation();
                onCloseRef.current?.();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            const idx = modalStack.lastIndexOf(token);
            if (idx !== -1) modalStack.splice(idx, 1);
        };
    }, []);

    if (typeof document === 'undefined') return null;

    return createPortal(
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className="modal" style={width ? { maxWidth: `min(${width}px, calc(100vw - 32px))` } : undefined}>
                <div className="spread" style={{ marginBottom: 18 }}>
                    <h2 style={{ fontSize: 19 }}>{title}</h2>
                    <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar">✕</button>
                </div>
                {children}
            </div>
        </div>,
        document.body
    );
}
