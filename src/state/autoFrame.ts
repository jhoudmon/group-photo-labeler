// Cadre posé d'un clic, ajusté au visage : le cadre apparaît tout de suite à la taille des voisins, puis la détection
// le recentre et le redimensionne sur le visage trouvé. Sans visage trouvé (profil, visage caché), il reste tel quel.

import { boxOverlap, calibrated, calibration, coherentSizes, cropAround, pickDetection, scanSizes, searchSizes, type Box } from '../domain/faceFit';
import { neighbours } from '../domain/frameSize';
import { addNewFaces, moveFace, session, type EditFace } from './session';

/** Voisins sur lesquels caler le cadre détecté */
const CALIBRATION_NEIGHBOURS = 3;

let image: { url: string; element: Promise<HTMLImageElement> } | undefined;

function sessionImage(): Promise<HTMLImageElement> {
    if (image?.url !== session.url) {
        const element = new Image();
        element.src = session.url;
        image = { url: session.url, element: element.decode().then(() => element) };
    }
    return image.element;
}

const detector = () => import('../detection/detector');

/** Prépare le modèle sans attendre le premier clic */
export function preloadDetector(): void {
    const start = () => detector().then(m => m.loadDetector()).catch(() => undefined);
    if ('requestIdleCallback' in window) {
        window.requestIdleCallback(start, { timeout: 3000 });
    } else {
        setTimeout(start, 1000);
    }
}

function toPixels(face: EditFace): Box {
    return { x: face.area.x * session.width, y: face.area.y * session.height, w: face.area.w * session.width, h: face.area.h * session.height };
}

/** Ajuste le cadre d'un visage qui vient d'être posé d'un clic ; ne fait rien si l'on a touché au cadre entre-temps */
export async function fitNewFace(id: number): Promise<void> {
    const face = session.faces.find(f => f.id === id);
    if (!face) {
        return;
    }
    const placed = { ...face.area };
    try {
        const { detectIn } = await detector();
        const element = await sessionImage();
        /** Visage qui contient le centre du cadre, cherché à la taille du cadre puis, pour le nouveau, à d'autres tailles */
        const find = async (frame: Box, sizes = [Math.max(frame.w, frame.h)]) => {
            for (const size of sizes) {
                const crop = cropAround(frame, size, session.width, session.height);
                const found = pickDetection(await detectIn(element, crop), frame);
                if (found) {
                    return found;
                }
            }
            return undefined;
        };
        const frame = toPixels(face);
        const found = await find(frame, searchSizes(Math.max(frame.w, frame.h), session.width, session.height));
        if (!found) {
            return;
        }
        const others = session.faces.filter(f => f.id !== id);
        const near = neighbours(placed, others.map(f => f.area), session.width, session.height).slice(0, CALIBRATION_NEIGHBOURS);
        const pairs = [];
        for (const i of near) {
            const frame = toPixels(others[i]);
            const detected = await find(frame);
            if (detected) {
                pairs.push({ frame, detected });
            }
        }
        const box = calibrated(found, calibration(pairs));
        const current = session.faces.find(f => f.id === id);
        if (current && sameArea(current.area, placed)) {
            moveFace(current, { x: box.x / session.width, y: box.y / session.height, w: box.w / session.width, h: box.h / session.height });
        }
    } catch (error) {
        console.warn('Détection du visage impossible ; le cadre garde la taille des voisins.', error);
    }
}

function sameArea(a: EditFace['area'], b: EditFace['area']): boolean {
    return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * Détecte tous les visages de la photo et n'ajoute que ceux qui manquent (comme « Ajouter les visages d'une autre
 * photo ») ; rend le nombre de visages ajoutés. Les cadres trouvés sont calés sur les cadres déjà posés qu'ils recouvrent.
 */
export async function detectAllFaces(options: { progress?: (done: number, total: number) => void; signal?: AbortSignal }): Promise<number> {
    const { detectAll } = await detector();
    const element = await sessionImage();
    const frames = session.faces.map(toPixels);
    const sizes = scanSizes(frames.map(f => Math.max(f.w, f.h)), session.width, session.height);
    const found = coherentSizes(await detectAll(element, session.width, session.height, sizes, options));
    const pairs = frames.flatMap(frame => {
        const detected = found.find(d => boxOverlap(d, frame) >= 0.3);
        return detected ? [{ frame, detected }] : [];
    });
    const c = calibration(pairs);
    return addNewFaces(found.map(d => {
        const box = calibrated(d, c);
        const w = Math.min(1, box.w / session.width);
        const h = Math.min(1, box.h / session.height);
        const inside = (center: number, size: number) => Math.min(1 - size / 2, Math.max(size / 2, center));
        return { area: { x: inside(box.x / session.width, w), y: inside(box.y / session.height, h), w, h }, name: '' };
    }));
}
