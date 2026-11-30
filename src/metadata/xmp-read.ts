// Lecture des données gérées par l'outil dans le XMP

import type { Area, Face, Location, PhotoMetadata } from './model';
import { NS, altText, descriptions, field, items, numberValue, property, text } from './rdf';

export interface XmpContent {
    metadata: PhotoMetadata;
    facesSource: 'mwg' | 'microsoft' | 'none';
    orientation?: number;
    cameraDate?: string;
}

export function readXmp(docs: Document[]): XmpContent {
    const nodes = docs.flatMap(descriptions);
    const location: Location = {
        sublocation: text(property(nodes, NS.iptcCore, 'Location'))?.trim() ?? '',
        city: text(property(nodes, NS.photoshop, 'City'))?.trim() ?? '',
        country: text(property(nodes, NS.photoshop, 'Country'))?.trim() ?? '',
    };
    let faces = regionItems(nodes).map(mwgFace).filter((face): face is Face => face !== undefined);
    attachFacesList(faces, nodes);
    let facesSource: XmpContent['facesSource'] = faces.length > 0 ? 'mwg' : 'none';
    if (faces.length === 0) {
        faces = microsoftFaces(nodes);
        if (faces.length > 0) {
            facesSource = 'microsoft';
        }
    }
    return {
        metadata: {
            title: altText(property(nodes, NS.dc, 'title'))?.trim() ?? '',
            date: text(property(nodes, NS.photoshop, 'DateCreated'))?.trim() ?? '',
            location,
            faces,
        },
        facesSource,
        orientation: numberValue(property(nodes, NS.tiff, 'Orientation')),
        cameraDate: text(property(nodes, NS.exif, 'DateTimeOriginal'))?.trim() || undefined,
    };
}

/** Régions MWG (visages et autres) de la photo */
export function regionItems(nodes: Element[]): Element[] {
    const regions = property(nodes, NS.mwgRs, 'Regions');
    if (regions === undefined || typeof regions === 'string') {
        return [];
    }
    return items(field(regions, NS.mwgRs, 'RegionList'));
}

/** Visage lu dans une région MWG ; rien pour une région qui n'est pas un visage exploitable (conservée telle quelle) */
export function mwgFace(item: Element): Face | undefined {
    const type = text(field(item, NS.mwgRs, 'Type'));
    if (type !== undefined && type !== 'Face') {
        return undefined;
    }
    const areaNode = field(item, NS.mwgRs, 'Area');
    if (areaNode === undefined || typeof areaNode === 'string') {
        return undefined;
    }
    const unit = text(field(areaNode, NS.stArea, 'unit'));
    if (unit !== undefined && unit !== 'normalized') {
        return undefined;
    }
    const area = {
        x: numberValue(field(areaNode, NS.stArea, 'x')),
        y: numberValue(field(areaNode, NS.stArea, 'y')),
        w: numberValue(field(areaNode, NS.stArea, 'w')),
        h: numberValue(field(areaNode, NS.stArea, 'h')),
    };
    if (!isArea(area)) {
        return undefined;
    }
    const face: Face = {
        area,
        name: text(field(item, NS.mwgRs, 'Name'))?.trim() ?? '',
        source: new XMLSerializer().serializeToString(item),
    };
    return face;
}

interface ListEntry {
    area: Area;
    number?: number;
    row?: number;
    link?: string;
}

/** Recouvrement minimal (intersection sur union) pour rattacher un élément de la liste de l'outil à un visage */
const MIN_OVERLAP = 0.5;

/**
 * Rattache aux visages le numéro, le rang et le lien de la liste de l'outil, par leur zone :
 * d'autres logiciels réécrivent les régions (ordre, décimales) sans connaître cette liste
 */
function attachFacesList(faces: Face[], nodes: Element[]): void {
    const entries: ListEntry[] = [];
    for (const item of items(property(nodes, NS.pdg, 'Faces'))) {
        const area = {
            x: numberValue(field(item, NS.pdg, 'X')),
            y: numberValue(field(item, NS.pdg, 'Y')),
            w: numberValue(field(item, NS.pdg, 'W')),
            h: numberValue(field(item, NS.pdg, 'H')),
        };
        if (isArea(area)) {
            entries.push({
                area,
                number: positiveInteger(numberValue(field(item, NS.pdg, 'Number'))),
                row: positiveInteger(numberValue(field(item, NS.pdg, 'Row'))),
                link: text(field(item, NS.pdg, 'Link'))?.trim() || undefined,
            });
        }
    }
    const pairs = faces.flatMap((face, f) => entries.map((entry, e) => ({ f, e, overlap: overlap(face.area, entry.area) })))
        .filter(pair => pair.overlap >= MIN_OVERLAP)
        .sort((a, b) => b.overlap - a.overlap);
    const usedFaces = new Set<number>();
    const usedEntries = new Set<number>();
    for (const { f, e } of pairs) {
        if (usedFaces.has(f) || usedEntries.has(e)) {
            continue;
        }
        usedFaces.add(f);
        usedEntries.add(e);
        const { number, row, link } = entries[e];
        Object.assign(faces[f], { number, row, link });
    }
}

/** Intersection sur union de deux zones */
export function overlap(a: Area, b: Area): number {
    const width = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const height = Math.min(a.y + a.h / 2, b.y + b.h / 2) - Math.max(a.y - a.h / 2, b.y - b.h / 2);
    if (width <= 0 || height <= 0) {
        return 0;
    }
    const intersection = width * height;
    return intersection / (a.w * a.h + b.w * b.h - intersection);
}

/** Visages de l'ancienne Galerie de photos de Windows (rectangle : coin haut gauche, largeur, hauteur) */
function microsoftFaces(nodes: Element[]): Face[] {
    const info = property(nodes, NS.mp, 'RegionInfo');
    if (info === undefined || typeof info === 'string') {
        return [];
    }
    const faces: Face[] = [];
    for (const item of items(field(info, NS.mpri, 'Regions'))) {
        const values = (text(field(item, NS.mpreg, 'Rectangle')) ?? '').split(',').map(v => Number(v.trim()));
        if (values.length !== 4 || values.some(v => !Number.isFinite(v))) {
            continue;
        }
        const [left, top, w, h] = values;
        const area = { x: left + w / 2, y: top + h / 2, w, h };
        if (isArea(area)) {
            faces.push({ area, name: text(field(item, NS.mpreg, 'PersonDisplayName'))?.trim() ?? '' });
        }
    }
    return faces;
}

function isArea(area: { x?: number; y?: number; w?: number; h?: number }): area is Area {
    const { x, y, w, h } = area;
    return x !== undefined && y !== undefined && w !== undefined && h !== undefined && w > 0 && h > 0;
}

function positiveInteger(value: number | undefined): number | undefined {
    return value !== undefined && Number.isInteger(value) && value > 0 ? value : undefined;
}
