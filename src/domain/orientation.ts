// Passage entre le repère de l'image enregistrée (celui des zones dans la photo, comme digiKam)
// et le repère de l'image affichée (après l'orientation EXIF, appliquée par le navigateur)

import type { Area } from '../metadata';

type Point = [number, number];

/** Point normalisé de l'image enregistrée vers l'image affichée, pour chaque orientation EXIF */
const TO_DISPLAY: Record<number, (x: number, y: number) => Point> = {
    1: (x, y) => [x, y],
    2: (x, y) => [1 - x, y],
    3: (x, y) => [1 - x, 1 - y],
    4: (x, y) => [x, 1 - y],
    5: (x, y) => [y, x],
    6: (x, y) => [1 - y, x],
    7: (x, y) => [1 - y, 1 - x],
    8: (x, y) => [y, 1 - x],
};

/** Orientation qui annule chacune des autres */
const INVERSE: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 8, 7: 7, 8: 6 };

function normalized(orientation: number): number {
    return TO_DISPLAY[orientation] ? orientation : 1;
}

/** Les orientations 5 à 8 échangent largeur et hauteur */
export function swapsAxes(orientation: number): boolean {
    return normalized(orientation) >= 5;
}

function transform(area: Area, orientation: number): Area {
    const [x, y] = TO_DISPLAY[orientation](area.x, area.y);
    return swapsAxes(orientation) ? { x, y, w: area.h, h: area.w } : { x, y, w: area.w, h: area.h };
}

export function toDisplay(area: Area, orientation: number): Area {
    return transform(area, normalized(orientation));
}

export function toStored(area: Area, orientation: number): Area {
    return transform(area, INVERSE[normalized(orientation)]);
}
