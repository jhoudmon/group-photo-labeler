// Numérotation des visages : rangs de haut en bas, chaque rang de gauche à droite
// (même calcul que faceDetector, sort_lines de numbering.py)

import type { Area } from '../metadata';

export interface Numbered {
    area: Area;
    number?: number;
    row?: number;
}

interface Box {
    index: number;
    left: number;
    top: number;
    bottom: number;
}

/**
 * Rangs des visages, en pixels de l'image affichée : le rang courant réunit les visages qui finissent
 * au-dessus du haut du visage le plus proche situé sous le visage le plus haut
 */
export function rows(areas: Area[], width: number, height: number): number[][] {
    let remaining: Box[] = areas.map((a, index) => ({
        index,
        left: (a.x - a.w / 2) * width,
        top: (a.y - a.h / 2) * height,
        bottom: (a.y + a.h / 2) * height,
    }));
    const result: number[][] = [];
    while (remaining.length > 0) {
        const highest = remaining.reduce((best, box) => (box.top < best.top ? box : best));
        const below = remaining.filter(box => box.top >= highest.bottom);
        const nearest = below.length === 0
            ? undefined
            : below.reduce((best, box) => (distance(box, highest) < distance(best, highest) ? box : best));
        const row = remaining.filter(box => nearest === undefined || box.bottom <= nearest.top);
        const rest = remaining.filter(box => !row.includes(box));
        if (row.length === 0) {
            // Garde-fou : chevauchements qui ne laisseraient aucun visage dans le rang
            row.push(highest);
            rest.splice(rest.indexOf(highest), 1);
        }
        row.sort((a, b) => a.left - b.left);
        result.push(row.map(box => box.index));
        remaining = rest;
    }
    return result;
}

function distance(box: Box, reference: Box): number {
    return Math.hypot(box.top - reference.bottom, box.left - reference.left);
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
 * Complète les visages sans numéro ou sans rang (écrits par un autre logiciel) :
 * sans aucun numéro, tous les visages sont numérotés par rangs ; sinon les visages sans numéro
 * prennent les numéros libres suivants, dans l'ordre des rangs. Un rang manquant est celui du calcul.
 */
export function completeNumbering<T extends Numbered>(faces: T[], width: number, height: number): T[] {
    if (faces.length === 0) {
        return faces;
    }
    const computed = renumber(faces, width, height);
    if (faces.every(f => f.number === undefined)) {
        return faces.map((face, i) => ({ ...face, ...computed[i] }));
    }
    let next = nextFreeNumber(faces);
    const order = faces.map((_, i) => i).sort((a, b) => computed[a].number - computed[b].number);
    const result = faces.map(face => ({ ...face }));
    for (const i of order) {
        if (result[i].number === undefined) {
            result[i].number = next++;
        }
        if (result[i].row === undefined) {
            result[i].row = computed[i].row;
        }
    }
    return result;
}
