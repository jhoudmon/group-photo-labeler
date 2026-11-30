// Contenu et mise en page de la légende des exports : titre, lieu et date, puis les noms rang par rang

import type { Area, Location } from '../metadata';
import { formatDateLong } from './date';

export interface CaptionFace {
    area: Area;
    name: string;
    number: number;
    row?: number;
}

export interface CaptionRow {
    label: string;
    /** « 12. Marie Dupont », de gauche à droite ; « ? » pour un visage sans nom */
    entries: string[];
}

export interface Caption {
    title: string;
    /** Lieu puis date : « Mairie, Lyon, France · 12 juin 1987 » */
    subtitle: string;
    rows: CaptionRow[];
}

export const ENTRY_SEPARATOR = ' · ';

export function caption(title: string, location: Location, date: string, faces: CaptionFace[]): Caption {
    const place = [location.sublocation, location.city, location.country].map(s => s.trim()).filter(Boolean).join(', ');
    const subtitle = [place, date.trim() ? formatDateLong(date) : ''].filter(Boolean).join(ENTRY_SEPARATOR);
    const byRow = new Map<number, CaptionFace[]>();
    for (const face of faces) {
        const row = face.row ?? 1;
        byRow.set(row, [...(byRow.get(row) ?? []), face]);
    }
    const rowNumbers = [...byRow.keys()].sort((a, b) => a - b);
    const rows = rowNumbers.map((row, i) => ({
        label: rowLabel(i, rowNumbers.length),
        entries: byRow
            .get(row)!
            .sort((a, b) => a.area.x - a.area.w / 2 - (b.area.x - b.area.w / 2))
            .map(f => `${f.number}. ${f.name.trim() || '?'}`),
    }));
    return { title: title.trim(), subtitle, rows };
}

/** « Rang du haut », « 2e rang »…, « Rang du bas » ; rien pour un seul rang */
export function rowLabel(index: number, count: number): string {
    if (count === 1) {
        return '';
    }
    if (index === 0) {
        return 'Rang du haut';
    }
    if (index === count - 1) {
        return 'Rang du bas';
    }
    return `${index + 1}e rang`;
}

/**
 * Découpe un rang en lignes d'au plus `maxWidth` : on coupe entre deux personnes, et dans un nom seulement s'il ne
 * tient pas seul sur une ligne. La première ligne commence après l'intitulé du rang (`indent`).
 */
export function wrapEntries(
    entries: string[],
    measure: (text: string) => number,
    maxWidth: number,
    indent = 0,
    separator = ENTRY_SEPARATOR,
): string[] {
    const lines: string[] = [];
    let line = '';
    let available = maxWidth - indent;
    const push = () => {
        lines.push(line);
        line = '';
        available = maxWidth;
    };
    for (const entry of entries) {
        const candidate = line ? line + separator + entry : entry;
        if (measure(candidate) <= available) {
            line = candidate;
            continue;
        }
        if (line) {
            push();
            if (measure(entry) <= available) {
                line = entry;
                continue;
            }
        }
        // nom trop long pour une ligne entière : coupé entre les mots
        for (const word of entry.split(' ')) {
            const next = line ? `${line} ${word}` : word;
            if (line && measure(next) > available) {
                push();
                line = word;
            } else {
                line = next;
            }
        }
    }
    if (line || lines.length === 0) {
        lines.push(line);
    }
    return lines;
}

/** Zone d'un visage dans l'image allongée de la bande de légende (la photo garde sa place en haut) */
export function areaWithBand(area: Area, imageHeight: number, totalHeight: number): Area {
    const ratio = imageHeight / totalHeight;
    return { x: area.x, y: area.y * ratio, w: area.w, h: area.h * ratio };
}

/** Nom du fichier exporté : « mariage.jpg » donne « mariage-numerotee.jpg » */
export function exportName(original: string, suffix: 'numerotee' | 'legendee'): string {
    const stem = original.replace(/\.[^.]+$/, '') || 'photo';
    return `${stem}-${suffix}.jpg`;
}
