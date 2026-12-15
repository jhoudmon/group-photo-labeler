// Consultation : visages reconnus par Immich, qui fait foi pour les visages et les noms, fusionnés avec ceux que
// l'outil a enregistrés dans la photo (conception, « Consultation par un lien »).

import type { Area, Face } from '../metadata';

/** Visage selon Immich : zone normalisée centrée dans l'image affichée (redressée), nom vide s'il n'est pas nommé */
export interface ImmichFace {
    /** Identifiant du visage dans Immich, qui ne change pas (les numéros, eux, sont recalculés à chaque ouverture) */
    id: string;
    area: Area;
    name: string;
    /** Rang corrigé dans l'outil, gardé par faceDetector (Immich n'a pas de rang) ; sinon calculé */
    row?: number;
    /** Personne d'Immich du visage (nommée ou non) ; outil d'édition seulement */
    person?: string;
}

export interface FusedFace extends Face {
    immichId?: string;
}

/**
 * Un visage de l'outil et un visage d'Immich sont le même visage quand le centre de chacun tombe dans l'autre cadre :
 * Immich trace des cadres serrés, l'outil ou digiKam des cadres larges (cheveux, menton), qu'un recouvrement en surface
 * ne rapprocherait pas ; le centre d'un grand cadre ne tombe pas dans le petit cadre d'un voisin.
 */
export function sameFace(a: Area, b: Area): boolean {
    const inside = (point: Area, box: Area) => Math.abs(point.x - box.x) < box.w / 2 && Math.abs(point.y - box.y) < box.h / 2;
    return inside(a, b) && inside(b, a);
}

/**
 * Visages montrés : tous ceux d'Immich ; un visage de l'outil qui désigne le même visage (sameFace) qu'un des siens
 * est ce visage, dont il complète le nom si Immich n'en a pas et apporte le lien ; un visage de l'outil qu'Immich n'a pas
 * trouvé s'ajoute. Sans visages d'Immich, ceux de l'outil, tels quels. Zones dans le repère de l'image affichée ;
 * numéros à recalculer (par rangs) dès qu'Immich a des visages.
 */
export function fuseFaces(tool: Face[], immich: ImmichFace[]): FusedFace[] {
    if (immich.length === 0) {
        return tool;
    }
    const toolFor = matchFaces(tool, immich);
    const matched = new Set(toolFor.values());
    const fromImmich: FusedFace[] = immich.map((face, i) => {
        const same = toolFor.has(i) ? tool[toolFor.get(i)!] : undefined;
        return {
            area: face.area,
            name: face.name.trim() || same?.name.trim() || '',
            link: same?.link,
            row: face.row,
            immichId: face.id,
        };
    });
    const toolOnly: FusedFace[] = tool
        .filter((_, t) => !matched.has(t))
        .map(face => ({ area: face.area, name: face.name, link: face.link }));
    return [...fromImmich, ...toolOnly];
}

/**
 * Visage de l'outil (indice) qui désigne le même visage que chaque visage d'Immich (indice), s'il y en a un : paires
 * des centres les plus proches aux plus éloignés, chaque visage ne servant qu'une fois
 */
export function matchFaces(tool: Face[], immich: ImmichFace[]): Map<number, number> {
    const pairs: { t: number; i: number; distance: number }[] = [];
    tool.forEach((face, t) => immich.forEach((other, i) => {
        if (sameFace(face.area, other.area)) {
            pairs.push({ t, i, distance: Math.hypot(face.area.x - other.area.x, face.area.y - other.area.y) });
        }
    }));
    pairs.sort((a, b) => a.distance - b.distance);
    const toolFor = new Map<number, number>();
    const matched = new Set<number>();
    for (const { t, i } of pairs) {
        if (!matched.has(t) && !toolFor.has(i)) {
            toolFor.set(i, t);
            matched.add(t);
        }
    }
    return toolFor;
}

/** Visage tel que le rend le serveur : cadre (coin haut gauche, largeur, hauteur, de 0 à 1), nom, rang gardé */
export interface RelayedFace {
    id: string;
    x: number;
    y: number;
    largeur: number;
    hauteur: number;
    nom: string;
    rang?: number | null;
    personne?: string | null;
}

/** Visage rendu par le serveur en zone centrée */
export function immichFace(relayed: RelayedFace): ImmichFace {
    return {
        id: relayed.id,
        area: { x: relayed.x + relayed.largeur / 2, y: relayed.y + relayed.hauteur / 2, w: relayed.largeur, h: relayed.hauteur },
        name: relayed.nom ?? '',
        ...(typeof relayed.rang === 'number' ? { row: relayed.rang } : {}),
        ...(typeof relayed.personne === 'string' ? { person: relayed.personne } : {}),
    };
}

/** Zone centrée ramenée au cadre attendu par le serveur (coin haut gauche, largeur, hauteur) */
export function toRelayedFrame(area: Area): { x: number; y: number; largeur: number; hauteur: number } {
    return { x: area.x - area.w / 2, y: area.y - area.h / 2, largeur: area.w, hauteur: area.h };
}
