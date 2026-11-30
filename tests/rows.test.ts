import { describe, expect, it } from 'vitest';
import { rows } from '../src/domain/numbering';
import type { Area } from '../src/metadata';

/**
 * Photo de groupe simulée : 5 rangs de 30 visages de 40 px en quinconce, espacés de `gap` px,
 * hauteurs irrégulières (±jitter), quelques absents (trous), rangs déformés par `bend`
 */
function group(gap: number, jitter: number, seed: number, bend: (x: number) => number) {
    let s = seed;
    const random = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const areas: Area[] = [];
    const truth: number[] = [];
    for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 30; c++) {
            if (random() > 0.9) {
                continue;
            }
            const x = 40 + c * 50 + (r % 2) * 25 + random() * 6;
            const y = 100 + r * gap + random() * jitter + bend(x);
            areas.push({ x: x / 2000, y: y / 1200, w: 40 / 2000, h: 40 / 1200 });
            truth.push(r);
        }
    }
    return { areas, truth };
}

function score(gap: number, jitter: number, seed: number, bend: (x: number) => number) {
    const { areas, truth } = group(gap, jitter, seed, bend);
    const found = rows(areas, 2000, 1200);
    const misplaced = found.reduce((sum, row) => {
        const counts = new Map<number, number>();
        row.forEach(i => counts.set(truth[i], (counts.get(truth[i]) ?? 0) + 1));
        return sum + row.length - Math.max(...counts.values());
    }, 0);
    const ordered = found.every(row => row.every((i, k) => k === 0 || areas[row[k - 1]].x <= areas[i].x));
    return { rows: found.length, misplaced, ordered };
}

describe('rangs d’une photo de groupe', () => {
    const shapes: [string, (x: number) => number][] = [
        ['droits', () => 0],
        ['penchés de 4 %', x => x * 0.04],
        ['en arc', x => 40 * ((x - 780) / 780) ** 2],
    ];
    for (const [name, bend] of shapes) {
        for (const [gap, jitter] of [[60, 5], [45, 8], [40, 8]]) {
            it(`${name}, espacés de ${gap} px (visages de 40 px), irréguliers de ±${jitter} px`, () => {
                for (const seed of [7919, 15838, 23757, 31676]) {
                    expect(score(gap, jitter, seed, bend)).toEqual({ rows: 5, misplaced: 0, ordered: true });
                }
            });
        }
    }
});

describe('rangs connus (corrigés à la main)', async () => {
    const { completeNumbering, inferRows } = await import('../src/domain/numbering');
    const at = (x: number, y: number): Area => ({ x, y, w: 0.04, h: 0.06 });
    // deux rangs bien séparés ; le visage 2 (x 0,3, rang du haut) a été passé à la main au rang du bas
    const areas = [at(0.1, 0.2), at(0.3, 0.2), at(0.5, 0.2), at(0.2, 0.5), at(0.4, 0.5)];
    const known = [1, 2, 1, 2, 2];

    it('gardent la correction faite à la main', () => {
        expect(inferRows(areas, known, 1000, 1000)).toEqual([0, 1, 0, 1, 1]);
    });

    it('un visage oublié au milieu d’un rang prend le rang de ses voisins', () => {
        const withNew = [...areas, at(0.3, 0.505)];
        expect(inferRows(withNew, [...known, undefined], 1000, 1000)).toEqual([0, 1, 0, 1, 1, 1]);
    });

    it('un rang entièrement nouveau se place entre les rangs connus, d’après sa hauteur', () => {
        const withRow = [...areas, at(0.15, 0.35), at(0.35, 0.35)];
        expect(inferRows(withRow, [...known, undefined, undefined], 1000, 1000)).toEqual([0, 2, 0, 2, 2, 1, 1]);
    });

    it('sans aucun rang connu, c’est le calcul', () => {
        expect(inferRows(areas, areas.map(() => undefined), 1000, 1000)).toEqual([0, 0, 0, 1, 1]);
    });

    it('un visage ajouté reçoit le numéro libre suivant et le rang de ses voisins', () => {
        const faces = areas.map((area, i) => ({ area, number: i + 1, row: known[i] }));
        const completed = completeNumbering<{ area: Area; number?: number; row?: number }>([...faces, { area: at(0.3, 0.505) }], 1000, 1000);
        expect(completed[5]).toMatchObject({ number: 6, row: 2 });
        expect(completed.slice(0, 5).map(f => f.row)).toEqual(known);
    });
});
