// Numérotation des visages : rangs de haut en bas, chaque rang de gauche à droite.
// Les rangs sont trouvés par chaînage : chaque visage est relié à son voisin de droite à peu près à la même hauteur ;
// une chaîne forme un rang. D'un voisin à l'autre, un rang reste presque horizontal : le calcul supporte les rangs
// serrés, penchés ou en arc (mesuré le 30/11/2026, là où le calcul d'origine de faceDetector échouait).

import type { Area } from '../metadata';

export interface Numbered {
    area: Area;
    number?: number;
    row?: number;
}

/** Voisin « du même rang » : écart vertical au plus une demi-hauteur, horizontal au plus trois largeurs */
const SAME_ROW_DY = 0.5;
const SAME_ROW_DX = 3;
/** Deux morceaux d'un rang coupé par un trou se rejoignent jusqu'à huit largeurs d'écart */
const GAP_DX = 8;

interface Point {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Rangs des visages (indices), de haut en bas, chacun de gauche à droite */
export function rows(areas: Area[], width: number, height: number): number[][] {
    const points: Point[] = areas.map(a => ({ x: a.x * width, y: a.y * height, w: a.w * width, h: a.h * height }));
    const parent = points.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const join = (i: number, j: number) => {
        parent[find(i)] = find(j);
    };

    points.forEach((a, i) => {
        const next = rightNeighbour(points, a, SAME_ROW_DX);
        if (next >= 0) {
            join(i, next);
        }
    });

    // Morceaux d'un même rang séparés par un trou : le dernier visage d'un morceau rejoint le premier du suivant
    let chains = groups(points, find);
    for (const chain of chains) {
        const last = chain[chain.length - 1];
        const next = rightNeighbour(points, points[last], GAP_DX, j => find(j) !== find(last) && isChainStart(j, chains));
        if (next >= 0) {
            join(last, next);
        }
    }
    chains = groups(points, find);

    const meanY = (chain: number[]) => chain.reduce((sum, i) => sum + points[i].y, 0) / chain.length;
    return chains.sort((a, b) => meanY(a) - meanY(b));
}

/** Voisin de droite le plus proche à peu près à la même hauteur ; -1 s'il n'y en a pas */
function rightNeighbour(points: Point[], a: Point, maxDx: number, accept: (j: number) => boolean = () => true): number {
    let best = -1;
    let bestCost = Infinity;
    points.forEach((b, j) => {
        const dx = b.x - a.x;
        const dy = Math.abs(b.y - a.y);
        const w = (a.w + b.w) / 2;
        const h = (a.h + b.h) / 2;
        if (dx <= 0 || dx > maxDx * w || dy > SAME_ROW_DY * h || !accept(j)) {
            return;
        }
        const cost = dx / w + (3 * dy) / h;
        if (cost < bestCost) {
            bestCost = cost;
            best = j;
        }
    });
    return best;
}

/** Chaînes (indices de gauche à droite) */
function groups(points: Point[], find: (i: number) => number): number[][] {
    const map = new Map<number, number[]>();
    points.forEach((_, i) => map.set(find(i), [...(map.get(find(i)) ?? []), i]));
    return [...map.values()].map(chain => chain.sort((a, b) => points[a].x - points[b].x));
}

function isChainStart(j: number, chains: number[][]): boolean {
    return chains.some(chain => chain[0] === j);
}

/** Numéros et rangs recalculés pour tous les visages */
export function renumber(faces: Numbered[], width: number, height: number): { number: number; row: number }[] {
    const result: { number: number; row: number }[] = new Array(faces.length);
    let number = 1;
    rows(faces.map(f => f.area), width, height).forEach((row, r) => {
        for (const index of row) {
            result[index] = { number: number++, row: r + 1 };
        }
    });
    return result;
}

export function nextFreeNumber(faces: Numbered[]): number {
    return faces.reduce((max, face) => Math.max(max, face.number ?? 0), 0) + 1;
}

/**
 * Rang de chaque visage (0 = rang du haut), en gardant les rangs déjà connus (corrigés à la main) :
 * un visage sans rang prend le rang le plus fréquent parmi les visages de sa chaîne qui en ont un ;
 * une chaîne sans aucun rang connu devient un rang à elle, placé d'après sa hauteur. Les rangs sont renumérotés sans trou.
 */
export function inferRows(areas: Area[], known: (number | undefined)[], width: number, height: number): number[] {
    const chains = rows(areas, width, height);
    if (known.every(r => r === undefined)) {
        const result = new Array<number>(areas.length);
        chains.forEach((chain, r) => chain.forEach(i => (result[i] = r)));
        return result;
    }
    // hauteur moyenne de chaque rang connu, pour placer une chaîne nouvelle entre eux
    const knownY = new Map<number, { sum: number; count: number }>();
    known.forEach((r, i) => {
        if (r !== undefined) {
            const entry = knownY.get(r) ?? { sum: 0, count: 0 };
            entry.sum += areas[i].y;
            entry.count++;
            knownY.set(r, entry);
        }
    });
    const rowMeans = [...knownY.entries()].map(([r, e]) => ({ r, y: e.sum / e.count })).sort((a, b) => a.y - b.y);

    const key = new Array<number>(areas.length);
    for (const chain of chains) {
        const counts = new Map<number, number>();
        chain.forEach(i => known[i] !== undefined && counts.set(known[i]!, (counts.get(known[i]!) ?? 0) + 1));
        const majority = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
        let fallback = majority;
        if (fallback === undefined) {
            // chaîne sans rang connu : entre les rangs connus qui l'encadrent
            const y = chain.reduce((sum, i) => sum + areas[i].y, 0) / chain.length;
            const below = rowMeans.find(m => m.y > y);
            fallback = below ? below.r - 0.5 : rowMeans[rowMeans.length - 1].r + 0.5;
        }
        chain.forEach(i => (key[i] = known[i] ?? fallback!));
    }
    const ordered = [...new Set(key)].sort((a, b) => a - b);
    return key.map(k => ordered.indexOf(k));
}

/**
 * Complète les visages sans numéro ou sans rang (ajoutés, ou écrits par un autre logiciel) : rangs déduits en gardant
 * ceux déjà connus ; sans aucun numéro, tous les visages sont numérotés rang par rang ; sinon les visages sans numéro
 * prennent les numéros libres suivants, dans l'ordre des rangs puis de gauche à droite.
 */
export function completeNumbering<T extends Numbered>(faces: T[], width: number, height: number): T[] {
    if (faces.length === 0) {
        return faces;
    }
    const rowOf = inferRows(faces.map(f => f.area), faces.map(f => f.row), width, height);
    const order = faces.map((_, i) => i).sort((a, b) =>
        rowOf[a] - rowOf[b] || (faces[a].area.x - faces[a].area.w / 2) - (faces[b].area.x - faces[b].area.w / 2));
    let next = faces.every(f => f.number === undefined) ? 1 : nextFreeNumber(faces);
    const result = faces.map((face, i) => ({ ...face, row: rowOf[i] + 1 }));
    for (const i of order) {
        if (result[i].number === undefined) {
            result[i].number = next++;
        }
    }
    return result;
}
