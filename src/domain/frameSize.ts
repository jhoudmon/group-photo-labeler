// Taille d'un cadre posé d'un clic : celle des visages voisins du même rang, à la même distance de l'appareil

import type { Area } from '../metadata';

/** Voisins pris en compte, les plus proches de chaque côté confondus */
const NEIGHBOURS = 4;
/** Même rang : écart vertical d'au plus une demi-hauteur de visage (comme le calcul des rangs) */
const SAME_ROW_DY = 0.5;
/** Sans voisin du même rang : les visages les plus proches, tous rangs confondus */
const NEAREST = 3;

/**
 * Taille normalisée d'un cadre centré en `at` : médiane des visages voisins du même rang ; sans voisin du même rang,
 * médiane des visages les plus proches ; sans visage, un carré de 8 % du petit côté de la photo.
 */
export function frameSizeAt(at: { x: number; y: number }, areas: Area[], width: number, height: number): { w: number; h: number } {
    if (areas.length === 0) {
        const side = 0.08 * Math.min(width, height);
        return { w: side / width, h: side / height };
    }
    const chosen = neighbours(at, areas, width, height).map(i => areas[i]);
    return { w: median(chosen.map(a => a.w)), h: median(chosen.map(a => a.h)) };
}

/** Visages voisins de `at` (indices) : les plus proches du même rang, sinon les plus proches tous rangs confondus */
export function neighbours(at: { x: number; y: number }, areas: Area[], width: number, height: number): number[] {
    const faces = areas.map((a, i) => ({
        i,
        dx: Math.abs(a.x - at.x) * width,
        dy: Math.abs(a.y - at.y) * height,
        h: a.h * height,
    }));
    const sameRow = faces.filter(f => f.dy <= SAME_ROW_DY * f.h).sort((a, b) => a.dx - b.dx).slice(0, NEIGHBOURS);
    const chosen = sameRow.length > 0
        ? sameRow
        : faces.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy)).slice(0, NEAREST);
    return chosen.map(f => f.i);
}

export function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
