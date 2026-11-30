// « Ajouter les visages d'une autre photo » : visages de la photo rendue par faceDetector (même image)

import type { Face } from '../metadata';
import { overlap } from '../metadata/xmp-read';
import { nextFreeNumber } from './numbering';

/** Recouvrement à partir duquel un visage de l'autre photo est considéré comme déjà présent */
export const SAME_FACE_OVERLAP = 0.3;

/**
 * Les visages existants restent tels quels (noms, numéros) ; seuls s'ajoutent ceux de l'autre photo
 * qui ne recouvrent aucun cadre existant, avec les numéros libres suivants, dans l'ordre de leurs numéros
 * (sinon de haut en bas et de gauche à droite). Leur rang reste à calculer.
 */
export function newFaces(existing: Face[], incoming: Face[]): Face[] {
    const sorted = [...incoming].sort((a, b) =>
        (a.number ?? Infinity) - (b.number ?? Infinity) || a.area.y - b.area.y || a.area.x - b.area.x);
    const kept: Face[] = [];
    let next = nextFreeNumber(existing);
    for (const face of sorted) {
        const present = [...existing, ...kept].some(other => overlap(other.area, face.area) >= SAME_FACE_OVERLAP);
        if (!present) {
            kept.push({ area: face.area, name: face.name, link: face.link, number: next++ });
        }
    }
    return kept;
}
