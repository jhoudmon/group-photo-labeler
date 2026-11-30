// Détection des visages dans le navigateur (TensorFlow.js, modèle BlazeFace inclus dans l'outil, sans connexion).
// Chargé à la demande : ce module n'est importé qu'au premier besoin.

import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-backend-cpu';
import { load, type BlazeFaceModel } from '@tensorflow-models/blazeface';
import model from './blazeface/model.json';
import weightsUrl from './blazeface/group1-shard1of1.bin?url';
import { mergeDetections, SCAN_FACTOR, scanTiles, type Box, type Detection } from '../domain/faceFit';

/** Le modèle travaille en 128 × 128 ; le carré lui est donné un peu plus grand pour une réduction de qualité */
const CROP_PIXELS = 256;

let loading: Promise<BlazeFaceModel> | undefined;

export function loadDetector(): Promise<BlazeFaceModel> {
    loading ??= (async () => {
        // WebGL quand le navigateur l'offre, sinon le calcul ordinaire (plus lent, mais quelques dizaines de millisecondes)
        if (!(await tf.setBackend('webgl').catch(() => false))) {
            await tf.setBackend('cpu');
        }
        await tf.ready();
        const weightData = await (await fetch(weightsUrl)).arrayBuffer();
        const handler = tf.io.fromMemory({
            modelTopology: model.modelTopology,
            weightSpecs: model.weightsManifest[0].weights as tf.io.WeightsManifestEntry[],
            weightData,
            format: model.format,
            generatedBy: model.generatedBy,
            convertedBy: model.convertedBy,
        });
        return load({ modelUrl: handler, maxFaces: 10 });
    })();
    loading.catch(() => (loading = undefined));
    return loading;
}

/** Visages trouvés dans le carré `crop` de l'image, en pixels de l'image */
export async function detectIn(image: HTMLImageElement, crop: Box): Promise<Detection[]> {
    const detector = await loadDetector();
    const size = Math.min(CROP_PIXELS, Math.round(crop.w));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d')!;
    const left = crop.x - crop.w / 2;
    const top = crop.y - crop.h / 2;
    context.drawImage(image, left, top, crop.w, crop.h, 0, 0, size, size);
    const faces = await detector.estimateFaces(canvas, false);
    const scale = crop.w / size;
    return faces.map(face => {
        const [x1, y1] = face.topLeft as [number, number];
        const [x2, y2] = face.bottomRight as [number, number];
        const score = Array.isArray(face.probability) ? face.probability[0] : 1;
        return {
            x: left + ((x1 + x2) / 2) * scale,
            y: top + ((y1 + y2) / 2) * scale,
            w: Math.abs(x2 - x1) * scale,
            h: Math.abs(y2 - y1) * scale,
            score,
        };
    });
}

/**
 * Tous les visages de la photo : parcours par carrés, pour chaque taille de visage cherchée. On ne garde d'un carré que
 * les visages de la taille cherchée (de la moitié au double) : les autres sont l'affaire d'un autre passage.
 * `signal` arrête le parcours (le résultat est alors rejeté par une `AbortError`).
 */
export async function detectAll(
    image: HTMLImageElement,
    width: number,
    height: number,
    faceSizes: number[],
    options: { progress?: (done: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<Detection[]> {
    const passes = faceSizes.map(size => ({ size, tiles: scanTiles(size, width, height, SCAN_FACTOR) }));
    const total = passes.reduce((n, p) => n + p.tiles.length, 0);
    const found: Detection[] = [];
    let done = 0;
    for (const { size, tiles } of passes) {
        for (const tile of tiles) {
            options.signal?.throwIfAborted();
            for (const d of await detectIn(image, tile)) {
                const s = Math.max(d.w, d.h);
                if (s >= size * 0.5 && s <= size * 2) {
                    found.push(d);
                }
            }
            options.progress?.(++done, total);
        }
    }
    return mergeDetections(found);
}
