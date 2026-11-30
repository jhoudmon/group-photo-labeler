import { describe, expect, it } from 'vitest';
import { areaWithBand, caption, exportName, rowLabel, wrapEntries } from '../src/domain/caption';
import { badgeBox } from '../src/io/exports';

const face = (x: number, row: number, number: number, name = '') => ({ area: { x, y: 0.2 * row, w: 0.06, h: 0.08 }, name, number, row });

describe('légende', () => {
    it('donne le titre, le lieu et la date, puis les noms rang par rang de gauche à droite', () => {
        const result = caption(
            ' Mariage de Paul et Marie ',
            { sublocation: 'Mairie', city: 'Lyon', country: 'France' },
            '1987-06-01',
            [face(0.6, 2, 5, 'Claire Petit'), face(0.2, 1, 1, 'Jean Martin'), face(0.4, 1, 2), face(0.2, 2, 4, 'Paul Dupont'), face(0.9, 1, 3, 'Marie')],
        );
        expect(result).toEqual({
            title: 'Mariage de Paul et Marie',
            subtitle: 'Mairie, Lyon, France · 1er juin 1987',
            rows: [
                { label: 'Rang du haut', entries: ['1. Jean Martin', '2. ?', '3. Marie'] },
                { label: 'Rang du bas', entries: ['4. Paul Dupont', '5. Claire Petit'] },
            ],
        });
    });

    it('omet ce qui manque', () => {
        const result = caption('', { sublocation: '', city: 'Lyon', country: '' }, '', [face(0.2, 1, 1)]);
        expect(result.subtitle).toBe('Lyon');
        expect(result.rows).toEqual([{ label: '', entries: ['1. ?'] }]);
        expect(caption('', { sublocation: '', city: '', country: '' }, '1987', []).subtitle).toBe('1987');
    });

    it('nomme les rangs du haut vers le bas', () => {
        expect([0, 1, 2, 3].map(i => rowLabel(i, 4))).toEqual(['Rang du haut', '2e rang', '3e rang', 'Rang du bas']);
    });
});

describe('découpage des lignes', () => {
    const measure = (text: string) => text.length;

    it('coupe entre deux personnes, la première ligne après l’intitulé', () => {
        const entries = ['1. Jean Martin', '2. ?', '3. Paul Dupont', '4. Marie Dupont'];
        expect(wrapEntries(entries, measure, 32, 10)).toEqual(['1. Jean Martin · 2. ?', '3. Paul Dupont · 4. Marie Dupont']);
    });

    it('coupe un nom trop long entre les mots', () => {
        expect(wrapEntries(['1. ?', '2. Marie-Hélène de La Tour du Pin'], measure, 16)).toEqual(['1. ?', '2. Marie-Hélène', 'de La Tour du', 'Pin']);
    });

    it('rend une ligne vide pour un rang vide', () => {
        expect(wrapEntries([], measure, 20)).toEqual(['']);
    });
});

describe('export', () => {
    it('garde la place des visages dans l’image allongée par la bande de légende', () => {
        const area = areaWithBand({ x: 0.5, y: 0.5, w: 0.1, h: 0.2 }, 3000, 4000);
        expect(area.x).toBe(0.5);
        expect(area.w).toBe(0.1);
        expect(area.y).toBeCloseTo(0.375);
        expect(area.h).toBeCloseTo(0.15);
    });

    it('nomme les fichiers d’après l’original', () => {
        expect(exportName('mariage 1987.JPG', 'numerotee')).toBe('mariage 1987-numerotee.jpg');
        expect(exportName('scan.png', 'legendee')).toBe('scan-legendee.jpg');
    });

    it('place le numéro juste sous le visage, ou au-dessus en bas de la photo', () => {
        const below = badgeBox({ x: 0.5, y: 0.3, w: 0.04, h: 0.06 }, 4000, 3000);
        expect(below.textHeight).toBeCloseTo(60);
        expect(below.cx).toBe(2000);
        expect(below.cy).toBeCloseTo(0.33 * 3000 + 6 + 57);
        const above = badgeBox({ x: 0.5, y: 0.96, w: 0.04, h: 0.06 }, 4000, 3000);
        expect(above.cy).toBeCloseTo(0.93 * 3000 - 6 - 57);
    });
});
