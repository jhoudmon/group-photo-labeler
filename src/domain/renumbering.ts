// Renumérotation : rangs proposés par le calcul, corrigés à la main (un visage passe au rang voisin),
// puis numéros attribués rang par rang, chaque rang de gauche à droite

import type { Area } from '../metadata';
import { rows } from './numbering';

/** Rang (0 = rang du haut) de chaque visage, d'après le calcul */
export function computedRows(areas: Area[], width: number, height: number): number[] {
    const rowOf = new Array<number>(areas.length);
    rows(areas, width, height).forEach((row, r) => row.forEach(index => (rowOf[index] = r)));
    return rowOf;
}

export interface Renumbered {
    /** Nouveau numéro de chaque visage */
    number: number;
    /** Rang (1 = rang du haut), après retrait des rangs devenus vides */
    row: number;
}

/** Numéros et rangs à partir du rang de chaque visage ; dans un rang, de gauche à droite */
export function numberingFromRows(areas: Area[], rowOf: number[]): Renumbered[] {
    const used = [...new Set(rowOf)].sort((a, b) => a - b);
    const result = new Array<Renumbered>(areas.length);
    let number = 1;
    used.forEach((r, position) => {
        const members = areas
            .map((area, index) => ({ index, left: area.x - area.w / 2 }))
            .filter(m => rowOf[m.index] === r)
            .sort((a, b) => a.left - b.left);
        for (const m of members) {
            result[m.index] = { number: number++, row: position + 1 };
        }
    });
    return result;
}

/** Ramène les rangs à 0, 1, 2… sans trou (un rang vidé disparaît) */
export function compactRows(rowOf: number[]): number[] {
    const used = [...new Set(rowOf)].sort((a, b) => a - b);
    return rowOf.map(r => used.indexOf(r));
}

/**
 * Fait passer des visages au rang voisin (delta = -1 : au-dessus, +1 : au-dessous), sans créer de rang :
 * un visage déjà au premier ou au dernier rang ne bouge pas
 */
export function moveToNeighbourRow(rowOf: number[], indices: number[], delta: -1 | 1): number[] {
    const last = Math.max(...rowOf);
    const result = [...rowOf];
    for (const i of indices) {
        const target = rowOf[i] + delta;
        if (target >= 0 && target <= last) {
            result[i] = target;
        }
    }
    return compactRows(result);
}
