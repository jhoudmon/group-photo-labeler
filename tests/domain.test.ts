import { describe, expect, it } from 'vitest';
import { formatDateInput, formatDateLong, parseDateInput } from '../src/domain/date';
import { newFaces } from '../src/domain/merge';
import { NameMemory } from '../src/domain/names';
import { completeNumbering, nextFreeNumber, renumber, rows } from '../src/domain/numbering';
import { toDisplay, toStored } from '../src/domain/orientation';
import type { Area, Face } from '../src/metadata';

describe('orientation', () => {
    it('place la zone dans l’image affichée, comme digiKam (essai du 30/11 : photo pivotée de 90°)', () => {
        expect(toDisplay({ x: 0.25, y: 0.2, w: 0.1, h: 0.15 }, 6)).toEqual({ x: 0.8, y: 0.25, w: 0.15, h: 0.1 });
    });

    it('revient au repère enregistré pour chaque orientation', () => {
        const area: Area = { x: 0.2, y: 0.7, w: 0.1, h: 0.3 };
        for (let o = 1; o <= 8; o++) {
            const back = toStored(toDisplay(area, o), o);
            expect(back.x).toBeCloseTo(area.x);
            expect(back.y).toBeCloseTo(area.y);
            expect(back.w).toBeCloseTo(area.w);
            expect(back.h).toBeCloseTo(area.h);
        }
    });

    it('traite une orientation inconnue comme normale', () => {
        expect(toDisplay({ x: 0.2, y: 0.3, w: 0.1, h: 0.1 }, 0)).toEqual({ x: 0.2, y: 0.3, w: 0.1, h: 0.1 });
    });
});

describe('date du cliché', () => {
    it.each([
        ['12/06/1987', '1987-06-12'], ['1/6/1987', '1987-06-01'], ['12.06.1987', '1987-06-12'],
        ['06/1987', '1987-06'], ['6 1987', '1987-06'], ['1987', '1987'], ['1987-06-12', '1987-06-12'], ['', ''],
    ])('« %s » donne « %s »', (input, xmp) => {
        expect(parseDateInput(input)).toEqual({ ok: true, xmp });
    });

    it.each(['31/02/1987', '13/1987', 'juin 1987', '87', 'vers 1950'])('refuse « %s »', input => {
        expect(parseDateInput(input).ok).toBe(false);
    });

    it('s’affiche dans la saisie et en toutes lettres', () => {
        expect(formatDateInput('1987-06-12T14:30:00')).toBe('12/06/1987');
        expect(formatDateInput('1987-06')).toBe('06/1987');
        expect(formatDateLong('1987-06-01')).toBe('1er juin 1987');
        expect(formatDateLong('1987-06')).toBe('juin 1987');
        expect(formatDateLong('1987')).toBe('1987');
    });
});

const face = (x: number, y: number, extra: Partial<Face> = {}): Face => ({ area: { x, y, w: 0.06, h: 0.08 }, name: '', ...extra });

describe('numérotation par rangs', () => {
    // deux rangs en quinconce, le second légèrement irrégulier
    const faces = [face(0.5, 0.21), face(0.1, 0.2), face(0.3, 0.19), face(0.2, 0.42), face(0.4, 0.4), face(0.6, 0.43)];

    it('regroupe les rangs de haut en bas, chacun de gauche à droite', () => {
        expect(rows(faces.map(f => f.area), 1000, 1000)).toEqual([[1, 2, 0], [3, 4, 5]]);
    });

    it('numérote rang par rang', () => {
        expect(renumber(faces, 1000, 1000).map(n => `${n.number}/${n.row}`)).toEqual(['3/1', '1/1', '2/1', '4/2', '5/2', '6/2']);
    });

    it('numérote tout par rangs quand aucun visage n’a de numéro', () => {
        expect(completeNumbering(faces, 1000, 1000).map(f => f.number)).toEqual([3, 1, 2, 4, 5, 6]);
    });

    it('donne aux seuls visages sans numéro les numéros libres suivants', () => {
        const partial = faces.map((f, i) => (i === 1 || i === 5 ? f : { ...f, number: 10 + i, row: 1 }));
        expect(completeNumbering(partial, 1000, 1000).map(f => f.number)).toEqual([10, 15, 12, 13, 14, 16]);
        expect(nextFreeNumber(partial)).toBe(15);
    });
});

describe('ajout des visages d’une autre photo', () => {
    it('n’ajoute que les visages qui ne recouvrent aucun cadre, avec les numéros suivants', () => {
        const existing = [face(0.2, 0.2, { name: 'Marie', number: 1 }), face(0.4, 0.2, { number: 2 })];
        const incoming = [
            face(0.205, 0.2, { number: 1 }), // déjà là (léger décalage)
            face(0.8, 0.6, { number: 3 }),
            face(0.6, 0.2, { number: 2 }),
            face(0.44, 0.2, { number: 4 }), // touche le cadre 2 sans être le même visage
        ];
        const added = newFaces(existing, incoming);
        expect(added.map(f => [f.area.x, f.number])).toEqual([[0.6, 3], [0.8, 4], [0.44, 5]]);
    });
});

describe('noms déjà saisis', () => {
    const storage = () => {
        const data = new Map<string, string>();
        return {
            getItem: (k: string) => data.get(k) ?? null,
            setItem: (k: string, v: string) => void data.set(k, v),
        } as unknown as Storage;
    };

    it('propose les noms par le début d’un mot, sans tenir compte des accents', () => {
        const memory = new NameMemory(storage());
        memory.remember('Marie Dupont', 'https://g.exemple/marie');
        memory.remember('Hélène Marin');
        memory.remember('Paul Martin');
        expect(memory.suggest('mar').map(n => n.name)).toEqual(['Marie Dupont', 'Paul Martin', 'Hélène Marin']);
        expect(memory.suggest('hele')).toEqual([{ name: 'Hélène Marin' }]);
        expect(memory.suggest('m')).toEqual([]);
    });

    it('se souvient d’une page à l’autre et garde le lien connu', () => {
        const shared = storage();
        new NameMemory(shared).remember('Marie Dupont', 'https://g.exemple/marie');
        const memory = new NameMemory(shared);
        memory.remember('Marie Dupont');
        expect(memory.suggest('marie')).toEqual([{ name: 'Marie Dupont', link: 'https://g.exemple/marie' }]);
    });

    it('fonctionne sans stockage', () => {
        const memory = new NameMemory(undefined);
        memory.remember('Marie Dupont');
        expect(memory.suggest('mar')).toHaveLength(1);
    });
});

describe('renumérotation', async () => {
    const { compactRows, computedRows, moveToNeighbourRow, numberingFromRows } = await import('../src/domain/renumbering');
    const areas = [face(0.5, 0.21), face(0.1, 0.2), face(0.3, 0.19), face(0.2, 0.42), face(0.4, 0.4), face(0.6, 0.43)].map(f => f.area);

    it('propose les rangs du calcul', () => {
        expect(computedRows(areas, 1000, 1000)).toEqual([0, 0, 0, 1, 1, 1]);
    });

    it('numérote rang par rang, de gauche à droite', () => {
        expect(numberingFromRows(areas, [0, 0, 0, 1, 1, 1]).map(n => `${n.number}/${n.row}`)).toEqual(['3/1', '1/1', '2/1', '4/2', '5/2', '6/2']);
    });

    it('fait passer un visage au rang voisin et renumérote', () => {
        const rowOf = moveToNeighbourRow([0, 0, 0, 1, 1, 1], [0], 1);
        expect(rowOf).toEqual([1, 0, 0, 1, 1, 1]);
        expect(numberingFromRows(areas, rowOf).map(n => n.number)).toEqual([5, 1, 2, 3, 4, 6]);
    });

    it('ne crée pas de rang au-dessus du premier ni au-dessous du dernier', () => {
        expect(moveToNeighbourRow([0, 0, 1], [0], -1)).toEqual([0, 0, 1]);
        expect(moveToNeighbourRow([0, 0, 1], [2], 1)).toEqual([0, 0, 1]);
    });

    it('fait disparaître un rang vidé', () => {
        expect(moveToNeighbourRow([0, 1, 2], [1], 1)).toEqual([0, 1, 1]);
        expect(compactRows([0, 2, 2, 5])).toEqual([0, 1, 1, 2]);
        expect(numberingFromRows(areas.slice(0, 3), [0, 2, 2]).map(n => n.row)).toEqual([1, 2, 2]);
    });
});

describe('taille d’un cadre posé d’un clic', async () => {
    const { frameSizeAt } = await import('../src/domain/frameSize');
    const area = (x: number, y: number, w: number, h: number): Area => ({ x, y, w, h });
    // rang du fond (petits visages) et premier rang (grands visages)
    const back = [0.1, 0.2, 0.3, 0.5, 0.6].map(x => area(x, 0.3, 0.04, 0.05));
    const front = [0.15, 0.35, 0.55].map(x => area(x, 0.7, 0.1, 0.12));

    it('prend la taille des voisins du même rang', () => {
        expect(frameSizeAt({ x: 0.4, y: 0.31 }, [...back, ...front], 1000, 1000)).toEqual({ w: 0.04, h: 0.05 });
        expect(frameSizeAt({ x: 0.75, y: 0.69 }, [...back, ...front], 1000, 1000)).toEqual({ w: 0.1, h: 0.12 });
    });

    it('ne garde que les plus proches du rang, en médiane', () => {
        const row = [area(0.1, 0.5, 0.02, 0.02), area(0.4, 0.5, 0.05, 0.05), area(0.5, 0.5, 0.06, 0.06), area(0.6, 0.5, 0.05, 0.05), area(0.7, 0.5, 0.07, 0.07)];
        expect(frameSizeAt({ x: 0.55, y: 0.5 }, row, 1000, 1000)).toEqual({ w: 0.055, h: 0.055 });
    });

    it('sans voisin du même rang, prend les visages les plus proches', () => {
        expect(frameSizeAt({ x: 0.3, y: 0.5 }, [...back, ...front], 1000, 1000).w).toBe(0.04);
    });

    it('sans visage, pose un carré de 8 % du petit côté', () => {
        expect(frameSizeAt({ x: 0.5, y: 0.5 }, [], 2000, 1000)).toEqual({ w: 0.04, h: 0.08 });
    });
});
