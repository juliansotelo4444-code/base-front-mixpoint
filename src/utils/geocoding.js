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
 * Distancia aproximada en kilómetros entre dos coordenadas (Haversine).
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizarNombreLocalidad(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').replace(/^[.\-\s]+|[.\-\s]+$/g, '').trim();
    if (!clean) return '';
    if (/^(caba|c\.a\.b\.a\.?|capital federal|ciudad aut[oó]noma de buenos aires|autonomous city of buenos aires)$/i.test(clean)) {
        return 'CABA';
    }
    const connectors = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y']);
    const isAllUpperOrLower = clean === clean.toUpperCase() || clean === clean.toLowerCase();
    if (!isAllUpperOrLower) return clean;
    return clean
        .toLowerCase()
        .split(' ')
        .map((word, idx) => {
            if (!word) return '';
            if (idx > 0 && connectors.has(word)) return word;
            return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(' ');
}

/**
 * Obtiene la localidad/zona de un pedido priorizando la localidad explícita
 * y, si falta, extrayéndola de los segmentos separados por coma de la dirección.
 */
export function extraerLocalidadDeDireccion(direccion = '', localidadExplicita = '') {
    const explicita = normalizarNombreLocalidad(localidadExplicita);
    if (explicita) return explicita;

    const dir = String(direccion || '').trim();
    if (!dir) return '';

    const segmentos = dir.split(',').map((s) => s.trim()).filter(Boolean);
    const noiseSet = new Set([
        'argentina',
        'república argentina',
        'republica argentina',
        'buenos aires',
        'provincia de buenos aires',
        'pcia de buenos aires',
        'pcia. de buenos aires',
        'bs as',
        'bs. as.',
        'gba',
        'gran buenos aires',
        'amba',
        'zona oeste',
        'zona sur',
        'zona norte'
    ]);
    const localidadConNumeros = /^(9 de julio|11 de septiembre|3 de febrero|25 de mayo|20 de junio|12 de octubre|1 de mayo)$/i;

    for (let i = segmentos.length - 1; i >= 0; i--) {
        const seg = segmentos[i].replace(/\s+/g, ' ').trim();
        if (!seg) continue;
        const lower = seg.toLowerCase();
        if (noiseSet.has(lower)) continue;
        if (/^[a-z]?\d{4}[a-z]{0,3}$/i.test(seg)) continue; // Código postal
        if (/^\d/.test(seg) && !localidadConNumeros.test(lower)) continue;
        if (/\d/.test(seg) && !localidadConNumeros.test(lower)) continue;
        if (/\b(piso|dpto|dto|depto|torre|casa|lote|mz|manzana|entre|entr|erntre|esq|esquina|timbre|pb|p\.b\.|local|oficina|of\.|calle|av|av\.|avenida)\b/i.test(lower)) {
            continue;
        }
        if (seg.length < 3 || seg.length > 45) continue;

        const norm = normalizarNombreLocalidad(seg);
        if (norm) return norm;
    }

    return '';
}

/**
 * Separa levemente marcadores que comparten exactamente las mismas coordenadas
 * (por ejemplo, centroides de localidad) en un círculo pequeño para que todos sean clicables,
 * manteniendo intactos `lat` y `lng` originales.
 */
export function aplicarJitterCoordenadasDuplicadas(pedidos = []) {
    if (!Array.isArray(pedidos) || pedidos.length === 0) return [];

    const grupos = new Map();
    const metas = pedidos.map((p) => {
        const lat = p?.lat != null ? Number(p.lat) : NaN;
        const lng = p?.lng != null ? Number(p.lng) : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return { key: null, lat: null, lng: null };
        }
        const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
        if (!grupos.has(key)) grupos.set(key, []);
        const idx = grupos.get(key).length;
        grupos.get(key).push(p);
        return { key, lat, lng, idx };
    });

    const radius = 0.00028;
    return pedidos.map((p, i) => {
        const meta = metas[i];
        if (!meta.key) return p;
        const group = grupos.get(meta.key);
        if (!group || group.length <= 1) {
            return { ...p, _displayLat: meta.lat, _displayLng: meta.lng };
        }
        const angle = (2 * Math.PI * meta.idx) / group.length;
        return {
            ...p,
            _displayLat: meta.lat + radius * Math.cos(angle),
            _displayLng: meta.lng + radius * Math.sin(angle)
        };
    });
}

/**
 * Ordena pedidos con coordenadas por vecino más cercano partiendo del Depósito Mix Point
 * y calcula la distancia total estimada en kilómetros.
 */
export function ordenarParadasDesdeDeposito(remitos = []) {
    const geocodificados = (Array.isArray(remitos) ? remitos : [])
        .filter((r) => r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined
            && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)))
        .map((r) => ({ ...r, lat: Number(r.lat), lng: Number(r.lng) }));

    const ordenados = [];
    let curLat = DEPOSITO_MIXPOINT.lat;
    let curLng = DEPOSITO_MIXPOINT.lng;
    let distanciaKm = 0;
    const restantes = [...geocodificados];

    while (restantes.length > 0) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const d = haversineKm(curLat, curLng, restantes[i].lat, restantes[i].lng);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        const [next] = restantes.splice(bestIdx, 1);
        distanciaKm += bestDist;
        ordenados.push(next);
        curLat = next.lat;
        curLng = next.lng;
    }

    return {
        ordenados,
        distanciaKm: Math.round(distanciaKm * 10) / 10
    };
}

/**
 * Ordena paradas por vecino más cercano a partir del Depósito Mix Point cuando tienen lat/lng,
 * y arma un enlace de ruta multi-parada en Google Maps.
 */
export function buildGoogleMapsRouteUrl(remitos = []) {
    if (!Array.isArray(remitos) || remitos.length === 0) return null;

    const { ordenados: conCoordsOrdenados } = ordenarParadasDesdeDeposito(remitos);
    const conCoordsIds = new Set(conCoordsOrdenados.map((r) => r.id));

    const sinCoords = remitos
        .filter((r) => !conCoordsIds.has(r.id))
        .map((r) => {
            const dir = (r.direccion_entrega || r.cliente_direccion || r.cliente_direccion_base || '').trim();
            const loc = (r.cliente_localidad || '').trim();
            if (!dir && !loc) return null;
            return [dir, loc, 'Buenos Aires', 'Argentina'].filter(Boolean).join(', ');
        })
        .filter(Boolean);

    const paradas = [
        ...conCoordsOrdenados.map((r) => `${r.lat.toFixed(6)},${r.lng.toFixed(6)}`),
        ...sinCoords
    ].slice(0, 10); // Google Maps soporta hasta 1 destino + 9 waypoints

    if (paradas.length === 0) return null;

    const origin = `${DEPOSITO_MIXPOINT.lat},${DEPOSITO_MIXPOINT.lng}`;
    const destination = paradas[paradas.length - 1];
    const waypoints = paradas.slice(0, -1);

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
