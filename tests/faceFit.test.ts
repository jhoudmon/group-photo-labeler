import { describe, expect, it } from 'vitest';
import { calibrated, calibration, cropAround, NO_CALIBRATION, pickDetection } from '../src/domain/faceFit';

describe('cadre ajusté au visage cliqué', () => {
    it('découpe un carré de trois tailles de visage autour du clic, sans sortir de la photo', () => {
        expect(cropAround({ x: 500, y: 400 }, 60, 2000, 1000)).toMatchObject({ x: 500, y: 400, side: 180 });
        expect(cropAround({ x: 20, y: 990 }, 60, 2000, 1000)).toMatchObject({ x: 90, y: 910, side: 180 });
        expect(cropAround({ x: 500, y: 400 }, 600, 2000, 1000)).toMatchObject({ x: 500, y: 500, side: 1000 });
    });

    it('retient le visage qui contient le point cliqué, le plus proche s’il y en a plusieurs', () => {
        const a = { x: 100, y: 100, w: 40, h: 40, score: 0.9 };
        const b = { x: 125, y: 100, w: 40, h: 40, score: 0.95 };
        expect(pickDetection([a, b], { x: 108, y: 104 })).toBe(a);
        expect(pickDetection([a, b], { x: 200, y: 100 })).toBeUndefined();
        // nez un peu bas : encore dans le visage, à 15 % près
        expect(pickDetection([a], { x: 100, y: 124 })).toBe(a);
    });

    it('se cale sur la façon dont les voisins sont tracés', () => {
        const pairs = [
            { frame: { x: 0, y: 105, w: 48, h: 60 }, detected: { x: 0, y: 100, w: 40, h: 40 } },
            { frame: { x: 0, y: 211, w: 50, h: 62 }, detected: { x: 0, y: 200, w: 42, h: 42 } },
            { frame: { x: 0, y: 304, w: 47, h: 57 }, detected: { x: 0, y: 300, w: 39, h: 39 } },
        ];
        const c = calibration(pairs);
        expect(c.scaleW).toBeCloseTo(1.2, 1);
        expect(c.scaleH).toBeCloseTo(1.5, 1);
        expect(c.shiftY).toBeCloseTo(0.125, 2);
        expect(calibrated({ x: 10, y: 50, w: 40, h: 40 }, c)).toEqual({ x: 10, y: 50 + c.shiftY * 40, w: 40 * c.scaleW, h: 40 * c.scaleH });
    });

    it('écarte un voisin mal détecté et ne cale rien sans voisin', () => {
        const wrong = { frame: { x: 0, y: 0, w: 40, h: 40 }, detected: { x: 0, y: 0, w: 120, h: 120 } };
        expect(calibration([wrong])).toEqual(NO_CALIBRATION);
        expect(calibration([])).toEqual(NO_CALIBRATION);
    });
});

describe('tailles de visage essayées', async () => {
    const { searchSizes } = await import('../src/domain/faceFit');

    it('essaie la taille attendue, puis plus petit, puis le double', () => {
        expect(searchSizes(320, 6000, 4000)).toEqual([320, 160, 80, 40, 640]);
    });

    it('ne cherche ni plus grand que la photo ne le permet, ni plus petit que 16 pixels', () => {
        expect(searchSizes(100, 600, 400)).toEqual([100, 50, 25, 133.33333333333334]);
        expect(searchSizes(30, 600, 400)).toEqual([30, 60]);
    });
});

describe('parcours de toute la photo', async () => {
    const { boxOverlap, mergeDetections, scanSizes, scanTiles } = await import('../src/domain/faceFit');

    it('couvre la photo de carrés qui se chevauchent de moitié', () => {
        const tiles = scanTiles(100, 1500, 900, 6);
        expect(tiles.map(t => [t.x, t.y])).toEqual([[300, 300], [600, 300], [900, 300], [1200, 300], [300, 600], [600, 600], [900, 600], [1200, 600]]);
        expect(tiles[0].w).toBe(600);
        // photo plus petite qu'un carré : carrés de la taille du petit côté
        expect(scanTiles(100, 400, 300, 6)).toEqual([{ x: 150, y: 150, w: 300, h: 300 }, { x: 250, y: 150, w: 300, h: 300 }]);
    });

    it('cherche autour de la taille des visages présents, sinon de 1,2 % à 9,6 % du petit côté', () => {
        expect(scanSizes([40, 50, 60], 6000, 4000)).toEqual([35, 50, 70]);
        expect(scanSizes([], 6000, 4000)).toEqual([48, 96, 192, 384]);
    });

    it('ne garde qu’une fois un visage trouvé dans plusieurs carrés, la détection la plus sûre', () => {
        const a = { x: 100, y: 100, w: 40, h: 40, score: 0.9 };
        const b = { x: 104, y: 102, w: 42, h: 40, score: 0.95 };
        const c = { x: 200, y: 100, w: 40, h: 40, score: 0.8 };
        expect(mergeDetections([a, b, c])).toEqual([b, c]);
        expect(boxOverlap(a, c)).toBe(0);
    });
});

describe('tailles cohérentes', async () => {
    const { coherentSizes } = await import('../src/domain/faceFit');
    const d = (w: number, score: number) => ({ x: 0, y: 0, w, h: w, score });

    it('écarte les détections bien plus petites ou plus grandes que les visages sûrs', () => {
        const faces = [d(90, 0.98), d(100, 0.97), d(95, 0.96), d(70, 0.95), d(140, 0.93)];
        const noise = [d(40, 0.94), d(50, 0.92), d(30, 0.8), d(200, 0.89)];
        expect(coherentSizes([...faces, ...noise])).toEqual(faces);
        expect(coherentSizes([])).toEqual([]);
    });
});
