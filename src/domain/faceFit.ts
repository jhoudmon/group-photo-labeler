// Cadre ajusté au visage cliqué : géométrie de la détection, indépendante du modèle.
// Le modèle cherche le visage dans un carré découpé autour du clic, où le visage est grand (ce pour quoi il est fait) ;
// son cadre est ensuite calé sur la façon dont les cadres voisins ont été tracés (faceDetector, digiKam, à la main).

import { median } from './frameSize';

/** Rectangle en pixels de l'image, par son centre */
export interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Detection extends Box {
    score: number;
}

/** Côté du carré découpé, en tailles de visage : le visage en occupe environ un tiers */
export const CROP_FACTOR = 3;
/** Un visage détecté convient s'il contient le point visé, à 15 % près de sa taille */
const CONTAINS_MARGIN = 0.15;
/** Écarts de calage admis : au-delà, la détection d'un voisin est jugée douteuse */
const SCALE_RANGE: [number, number] = [0.6, 1.8];
const SHIFT_RANGE: [number, number] = [-0.4, 0.4];

/** Carré autour de `center`, dans l'image */
export function cropAround(center: { x: number; y: number }, faceSize: number, width: number, height: number): Box & { side: number } {
    const side = Math.min(CROP_FACTOR * faceSize, width, height);
    const x = Math.min(width - side / 2, Math.max(side / 2, center.x));
    const y = Math.min(height - side / 2, Math.max(side / 2, center.y));
    return { x, y, w: side, h: side, side };
}

/** Plus petit visage cherché, en pixels de l'image : en dessous, le modèle ne voit plus rien d'utile */
const MIN_FACE = 16;

/**
 * Tailles de visage à essayer, dans l'ordre : la taille attendue (celle des voisins), puis de plus en plus petit, puis
 * le double. La taille attendue peut être bien trop grande (premier visage d'une photo où ils sont petits, ou voisins
 * mal cadrés) : sans ces essais, le visage ne ferait que quelques pixels dans le carré et ne serait jamais trouvé.
 */
export function searchSizes(expected: number, width: number, height: number): number[] {
    const largest = Math.min(width, height) / CROP_FACTOR;
    const sizes = [1, 0.5, 0.25, 0.125, 2].map(k => Math.min(largest, expected * k)).filter(s => s >= MIN_FACE);
    return [...new Set(sizes)];
}

/** Visage détecté qui contient le point visé ; le plus proche de lui si plusieurs ; aucun sinon */
export function pickDetection(detections: Detection[], at: { x: number; y: number }): Detection | undefined {
    const containing = detections.filter(d =>
        Math.abs(at.x - d.x) <= d.w * (0.5 + CONTAINS_MARGIN) && Math.abs(at.y - d.y) <= d.h * (0.5 + CONTAINS_MARGIN));
    return containing.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
}

/** Façon dont les cadres voisins sont tracés par rapport au modèle : rapports de taille et décalage vertical */
export interface Calibration {
    scaleW: number;
    scaleH: number;
    /** Décalage vertical du centre, en hauteurs du cadre détecté */
    shiftY: number;
}

export const NO_CALIBRATION: Calibration = { scaleW: 1, scaleH: 1, shiftY: 0 };

/** Calage d'après des voisins (cadre tracé, cadre détecté) ; sans voisin exploitable, aucun calage */
export function calibration(pairs: { frame: Box; detected: Box }[]): Calibration {
    const usable = pairs
        .map(({ frame, detected }) => ({
            scaleW: frame.w / detected.w,
            scaleH: frame.h / detected.h,
            shiftY: (frame.y - detected.y) / detected.h,
        }))
        .filter(c => within(c.scaleW, SCALE_RANGE) && within(c.scaleH, SCALE_RANGE) && within(c.shiftY, SHIFT_RANGE));
    if (usable.length === 0) {
        return NO_CALIBRATION;
    }
    return {
        scaleW: median(usable.map(c => c.scaleW)),
        scaleH: median(usable.map(c => c.scaleH)),
        shiftY: median(usable.map(c => c.shiftY)),
    };
}

export function calibrated(detected: Box, c: Calibration): Box {
    return { x: detected.x, y: detected.y + c.shiftY * detected.h, w: detected.w * c.scaleW, h: detected.h * c.scaleH };
}

function within(value: number, [min, max]: [number, number]): boolean {
    return value >= min && value <= max;
}

/**
 * Côté des carrés du parcours de toute la photo, en tailles de visage. Mesuré le 30/11/2026 (congrès Solvay dans une
 * image deux fois plus grande, visages à 1,6 % du petit côté) : 3 tailles, 29 visages sur 29 mais 138 faux visages et
 * quatre fois plus de carrés ; 6 tailles, 29 sur 29 et 6 faux visages ; 10 tailles, 16 à 23 sur 29.
 */
export const SCAN_FACTOR = 6;

/**
 * Tailles de visage cherchées en parcourant toute la photo : autour de la taille des visages présents, sinon de 1,2 %
 * à 9,6 % du petit côté (chaque passage garde les visages de la moitié au double de sa taille)
 */
export function scanSizes(existing: number[], width: number, height: number): number[] {
    if (existing.length > 0) {
        const size = median(existing);
        return [0.7, 1, 1.4].map(k => k * size);
    }
    return [0.012, 0.024, 0.048, 0.096].map(k => k * Math.min(width, height));
}

/**
 * Carrés qui couvrent toute la photo pour chercher des visages d'une taille donnée : chaque carré fait `factor` tailles
 * de visage, et deux carrés voisins se chevauchent de moitié, pour qu'un visage tienne entier dans au moins un carré.
 */
export function scanTiles(faceSize: number, width: number, height: number, factor: number): Box[] {
    const side = Math.min(factor * faceSize, width, height);
    const step = side / 2;
    const positions = (length: number) => {
        const count = Math.max(1, Math.ceil((length - side) / step) + 1);
        return Array.from({ length: count }, (_, i) => (count === 1 ? length / 2 : side / 2 + (i * (length - side)) / (count - 1)));
    };
    return positions(height).flatMap(y => positions(width).map(x => ({ x, y, w: side, h: side })));
}

/** Recouvrement de deux rectangles (intersection sur union) */
export function boxOverlap(a: Box, b: Box): number {
    const w = Math.max(0, Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2));
    const h = Math.max(0, Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2));
    const inter = w * h;
    return inter / (a.w * a.h + b.w * b.h - inter);
}

/** Un même visage trouvé dans plusieurs carrés n'est gardé qu'une fois : la détection la plus sûre */
export function mergeDetections(detections: Detection[], overlap = 0.3): Detection[] {
    const kept: Detection[] = [];
    for (const d of [...detections].sort((a, b) => b.score - a.score)) {
        if (!kept.some(k => boxOverlap(k, d) >= overlap)) {
            kept.push(d);
        }
    }
    return kept;
}

/** Détections sûres, dont la taille médiane sert de référence */
const CONFIDENT = 0.9;
/** Écart de taille admis autour de la référence : un premier rang peut être nettement plus grand que le fond */
const COHERENT_SIZE: [number, number] = [0.6, 1.7];

/**
 * Sur une photo de groupe, les visages ont des tailles proches : on écarte les détections bien plus petites ou plus
 * grandes que la taille médiane des détections sûres (taches, mains, chapeaux, motifs du décor). Mesuré le 30/11/2026
 * sur le congrès Solvay : les faux visages avaient des indices de confiance aussi élevés que les vrais, mais 19 sur 24
 * faisaient moins de 53 px pour des visages de 80 à 106 px.
 */
export function coherentSizes(detections: Detection[]): Detection[] {
    if (detections.length === 0) {
        return [];
    }
    const confident = detections.filter(d => d.score >= CONFIDENT);
    const reference = median((confident.length > 0 ? confident : detections).map(d => Math.max(d.w, d.h)));
    return detections.filter(d => within(Math.max(d.w, d.h) / reference, COHERENT_SIZE));
}
