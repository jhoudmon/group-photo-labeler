// Zoom et déplacement de la photo : un pixel de l'image affichée vaut `scale` pixels à l'écran,
// décalé de (x, y) dans le cadre de la visionneuse

import { reactive } from 'vue';

export interface Viewport {
    scale: number;
    x: number;
    y: number;
    /** Taille du cadre de la visionneuse */
    frameWidth: number;
    frameHeight: number;
    /** Taille de l'image affichée, en pixels */
    imageWidth: number;
    imageHeight: number;
}

const MAX_PIXEL_SCALE = 8;

export function createViewport() {
    const view = reactive<Viewport>({ scale: 1, x: 0, y: 0, frameWidth: 1, frameHeight: 1, imageWidth: 1, imageHeight: 1 });
    let animation = 0;

    const fitScale = () => Math.min(view.frameWidth / view.imageWidth, view.frameHeight / view.imageHeight) * 0.96;
    const minScale = () => fitScale() * 0.5;
    const maxScale = () => Math.max(fitScale() * 2, MAX_PIXEL_SCALE);
    const clampScale = (s: number) => Math.min(maxScale(), Math.max(minScale(), s));

    /** Garde au moins un quart de la photo visible */
    function clampPosition() {
        const w = view.imageWidth * view.scale;
        const h = view.imageHeight * view.scale;
        const marginX = Math.min(w, view.frameWidth) * 0.25;
        const marginY = Math.min(h, view.frameHeight) * 0.25;
        view.x = Math.min(view.frameWidth - marginX, Math.max(marginX - w, view.x));
        view.y = Math.min(view.frameHeight - marginY, Math.max(marginY - h, view.y));
    }

    function stop() {
        cancelAnimationFrame(animation);
        animation = 0;
    }

    function fit() {
        stop();
        view.scale = fitScale();
        view.x = (view.frameWidth - view.imageWidth * view.scale) / 2;
        view.y = (view.frameHeight - view.imageHeight * view.scale) / 2;
    }

    /** Zoom autour d'un point du cadre, qui reste sous le pointeur */
    function zoomAt(frameX: number, frameY: number, factor: number) {
        stop();
        const scale = clampScale(view.scale * factor);
        const ratio = scale / view.scale;
        view.x = frameX - (frameX - view.x) * ratio;
        view.y = frameY - (frameY - view.y) * ratio;
        view.scale = scale;
        clampPosition();
    }

    function zoomBy(factor: number) {
        zoomAt(view.frameWidth / 2, view.frameHeight / 2, factor);
    }

    function panBy(dx: number, dy: number) {
        stop();
        view.x += dx;
        view.y += dy;
        clampPosition();
    }

    /**
     * Centre la vue sur un point de l'image (normalisé), avec un zoom au moins suffisant pour qu'une hauteur
     * donnée (normalisée) fasse `minScreenHeight` pixels à l'écran ; animé
     */
    function centerOn(nx: number, ny: number, height?: number, minScreenHeight = 90) {
        stop();
        let scale = view.scale;
        if (height !== undefined) {
            const needed = minScreenHeight / (height * view.imageHeight);
            scale = clampScale(Math.max(scale, Math.min(needed, maxScale())));
        }
        const target = {
            scale,
            x: view.frameWidth / 2 - nx * view.imageWidth * scale,
            y: view.frameHeight / 2 - ny * view.imageHeight * scale,
        };
        const start = { scale: view.scale, x: view.x, y: view.y };
        const begin = performance.now();
        const step = (now: number) => {
            const t = Math.min(1, (now - begin) / 220);
            const e = 1 - (1 - t) ** 3;
            view.scale = start.scale + (target.scale - start.scale) * e;
            view.x = start.x + (target.x - start.x) * e;
            view.y = start.y + (target.y - start.y) * e;
            animation = t < 1 ? requestAnimationFrame(step) : 0;
        };
        animation = requestAnimationFrame(step);
    }

    /** Point normalisé de l'image sous un point du cadre */
    function toImage(frameX: number, frameY: number) {
        return {
            x: (frameX - view.x) / (view.imageWidth * view.scale),
            y: (frameY - view.y) / (view.imageHeight * view.scale),
        };
    }

    function resize(frameWidth: number, frameHeight: number, imageWidth: number, imageHeight: number) {
        const first = view.imageWidth !== imageWidth || view.imageHeight !== imageHeight || view.frameWidth <= 1;
        Object.assign(view, { frameWidth, frameHeight, imageWidth, imageHeight });
        if (first) {
            fit();
        } else {
            clampPosition();
        }
    }

    return { view, fit, fitScale, zoomAt, zoomBy, panBy, centerOn, toImage, resize };
}

export type ViewportControl = ReturnType<typeof createViewport>;
