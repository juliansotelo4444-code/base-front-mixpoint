/**
 * Utilidades de geocodificación gratuita (Nominatim / OpenStreetMap),
 * colores de repartidores y enlaces de rutas multi-parada en Google Maps.
 */

export const DEPOSITO_MIXPOINT = {
    lat: -34.6584,
    lng: -58.6672,
    nombre: 'Depósito Mix Point (Ituzaingó)',
    direccion: 'Ituzaingó, Buenos Aires, Argentina'
};

export const DRIVER_COLOR_PALETTE = [
    { name: 'Azul', hex: '#2563EB', bg: '#DBEAFE', border: '#93C5FD', text: '#1E3A8A' },
    { name: 'Verde', hex: '#16A34A', bg: '#DCFCE7', border: '#86EFAC', text: '#14532D' },
    { name: 'Violeta', hex: '#7C3AED', bg: '#EDE9FE', border: '#C4B5FD', text: '#4C1D95' },
    { name: 'Naranja', hex: '#EA580C', bg: '#FFEDD5', border: '#FDBA74', text: '#7C2D12' },
    { name: 'Rojo', hex: '#DC2626', bg: '#FEE2E2', border: '#FCA5A5', text: '#7F1D1D' },
    { name: 'Cian', hex: '#0891B2', bg: '#CFFAFE', border: '#67E8F9', text: '#164E63' },
    { name: 'Rosa', hex: '#DB2777', bg: '#FCE7F3', border: '#F9A8D4', text: '#831843' },
    { name: 'Índigo', hex: '#4F46E5', bg: '#E0E7FF', border: '#A5B4FC', text: '#312E81' }
];

export const UNASSIGNED_COLOR = {
    name: 'Sin asignar',
    hex: '#64748B',
    accentHex: '#F59E0B',
    bg: '#FEF3C7',
    border: '#FCD34D',
    text: '#78350F'
};

/**
 * Asigna un color fijo y determinístico a cada usuario activo.
 */
export function getDriverColor(userId, usuarios = []) {
    if (userId === null || userId === undefined || userId === '') {
        return UNASSIGNED_COLOR;
    }
    const idNum = Number(userId);
    const idx = usuarios.findIndex((u) => Number(u.id) === idNum);
    if (idx >= 0) {
        return DRIVER_COLOR_PALETTE[idx % DRIVER_COLOR_PALETTE.length];
    }
    return DRIVER_COLOR_PALETTE[Math.abs(idNum) % DRIVER_COLOR_PALETTE.length];
}

/**
 * Detecta si un remito tiene mercadería frágil según datos de despacho u observaciones.
 */
export function esPedidoFragil(remito) {
    if (!remito) return false;
    if (remito.datos_despacho?.fragil === true) return true;
    const texto = [
        remito.observaciones,
        remito.datos_despacho?.notas,
        remito.datos_despacho?.tipo_carga
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return /fr[aá]gil|vidrio|delicado|frasco/.test(texto);
}

/**
 * Normaliza el estado operativo del remito para mostrar en el mapa (PENDIENTE / EN PREP. / LISTO).
 */
export function getEstadoLogisticoLabel(estado) {
    if (estado === 'en_camino' || estado === 'entregado') {
        return { label: 'LISTO', bg: '#D1FAE5', color: '#065F46', border: '#A7F3D0' };
    }
    if (estado === 'en_preparacion') {
        return { label: 'EN PREP.', bg: '#DBEAFE', color: '#1E40AF', border: '#BFDBFE' };
    }
    return { label: 'PENDIENTE', bg: '#FEF3C7', color: '#92400E', border: '#FDE68A' };
}

/**
 * Geocodifica una dirección desde el cliente usando Nominatim API (OpenStreetMap).
 * - 1er intento: `${address}, ${city}, Buenos Aires, Argentina`
 * - 2do intento (fallback): `${city}, Buenos Aires, Argentina`
 */
export async function geocodeAddress(address, city = '') {
    const dir = String(address || '').trim();
    const loc = String(city || '').trim();
    if (!dir && !loc) return null;

    const queryNom = async (q) => {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ar&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, {
            headers: {
                Accept: 'application/json',
                'Accept-Language': 'es-AR,es;q=0.9'
            }
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (!Array.isArray(data) || data.length === 0) return null;
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { lat, lng, displayName: data[0].display_name || q };
    };

    if (dir) {
        const q1 = [dir, loc, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
        const r1 = await queryNom(q1);
        if (r1) return { ...r1, precision: 'exacta' };
    }

    if (loc) {
        await new Promise((r) => setTimeout(r, 1050));
        const q2 = `${loc}, Buenos Aires, Argentina`;
        const r2 = await queryNom(q2);
        if (r2) return { ...r2, precision: 'localidad' };
    }

    return null;
}

/**
 * Ordena paradas por vecino más cercano a partir del Depósito Mix Point cuando tienen lat/lng,
 * y arma un enlace de ruta multi-parada en Google Maps.
 */
export function buildGoogleMapsRouteUrl(remitos = []) {
    if (!Array.isArray(remitos) || remitos.length === 0) return null;

    const conDestino = remitos
        .map((r) => {
            const hasCoords = r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined
                && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng));
            const dir = (r.direccion_entrega || r.cliente_direccion || r.cliente_direccion_base || '').trim();
            const loc = (r.cliente_localidad || '').trim();
            const pointStr = hasCoords
                ? `${Number(r.lat).toFixed(6)},${Number(r.lng).toFixed(6)}`
                : [dir, loc, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');

            if (!hasCoords && !dir && !loc) return null;
            return {
                id: r.id,
                hasCoords,
                lat: hasCoords ? Number(r.lat) : null,
                lng: hasCoords ? Number(r.lng) : null,
                pointStr
            };
        })
        .filter(Boolean);

    if (conDestino.length === 0) return null;

    // Ordenamiento greedy por cercanía desde Depósito Mix Point para los puntos geocodificados
    const geocodificados = conDestino.filter((p) => p.hasCoords);
    const sinCoords = conDestino.filter((p) => !p.hasCoords);
    const ordenados = [];
    let curLat = DEPOSITO_MIXPOINT.lat;
    let curLng = DEPOSITO_MIXPOINT.lng;
    const restantes = [...geocodificados];

    while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const dLat = restantes[i].lat - curLat;
            const dLng = restantes[i].lng - curLng;
            const d = dLat * dLat + dLng * dLng;
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const [next] = restantes.splice(bestIdx, 1);
        ordenados.push(next);
        curLat = next.lat;
        curLng = next.lng;
    }

    const paradas = [...ordenados, ...sinCoords].slice(0, 10); // Google Maps soporta hasta 1 destino + 9 waypoints
    const origin = `${DEPOSITO_MIXPOINT.lat},${DEPOSITO_MIXPOINT.lng}`;
    const destination = paradas[paradas.length - 1].pointStr;
    const waypoints = paradas.slice(0, -1).map((p) => p.pointStr);

    const params = new URLSearchParams({
        api: '1',
        origin,
        destination,
        travelmode: 'driving'
    });
    if (waypoints.length > 0) {
        params.set('waypoints', waypoints.join('|'));
    }

    return `https://www.google.com/maps/dir/?${params.toString()}`;
}
