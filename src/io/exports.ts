// Exports : photo numérotée et photo légendée, en JPEG pleine résolution, avec les données de la photo.
// L'image est redessinée (numéros, légende) : c'est la seule fois où l'outil produit une nouvelle image.

import { writePhoto, type Area, type PhotoMetadata } from '../metadata';
import { areaWithBand, caption, wrapEntries, type CaptionFace } from '../domain/caption';

const QUALITY = 0.92;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const INK = '#1c1b19';
const MUTED = '#5a554d';

export interface ExportSource {
    /** Image affichée (orientation appliquée) */
    image: HTMLImageElement;
    width: number;
    height: number;
    /** Données de la photo, zones dans le repère de l'image affichée */
    metadata: PhotoMetadata;
    faces: CaptionFace[];
}

export async function numberedPhoto(source: ExportSource): Promise<Uint8Array> {
    const canvas = newCanvas(source.width, source.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(source.image, 0, 0, source.width, source.height);
    drawBadges(context, source.faces, source.width, source.height);
    return withMetadata(canvas, source.metadata);
}

export async function captionedPhoto(source: ExportSource): Promise<Uint8Array> {
    const { width, height, metadata } = source;
    const content = caption(metadata.title, metadata.location, metadata.date, source.faces);
    const measuring = newCanvas(1, 1).getContext('2d')!;
    const band = layoutBand(measuring, content, width);
    const total = height + band.height;
    const canvas = newCanvas(width, total);
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, total);
    context.drawImage(source.image, 0, 0, width, height);
    drawBadges(context, source.faces, width, height);
    band.draw(context, height);
    const faces = metadata.faces.map(face => ({ ...face, area: areaWithBand(face.area, height, total) }));
    return withMetadata(canvas, { ...metadata, faces });
}

function newCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

async function withMetadata(canvas: HTMLCanvasElement, metadata: PhotoMetadata): Promise<Uint8Array> {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob) {
        throw new Error('Le navigateur n’a pas pu produire l’image (photo trop grande ?).');
    }
    return writePhoto(new Uint8Array(await blob.arrayBuffer()), metadata);
}

// Style des numéros repris de faceDetector : chiffres rouges cerclés de noir, d'un tiers de la hauteur du visage,
// sur un ovale blanc à 30 % d'opacité
const NUMBER_COLOR = '#ff0000';
const NUMBER_OUTLINE = '#000000';
const OVAL_OPACITY = 0.3;
/** Hauteur des chiffres rapportée à la taille de la police */
const DIGIT_HEIGHT = 0.72;

/**
 * Place du numéro, centré sous le visage, juste sous le menton (au-dessus du visage s'il touche le bas de la photo) :
 * centre, hauteur des chiffres et demi-hauteur de l'ovale, en pixels
 */
export function badgeBox(area: Area, width: number, height: number): { cx: number; cy: number; textHeight: number; ry: number } {
    const textHeight = Math.max((area.h * height) / 3, 0.006 * Math.min(width, height), 10);
    const ry = textHeight * 0.95;
    const gap = textHeight * 0.1;
    const cx = area.x * width;
    let cy = (area.y + area.h / 2) * height + gap + ry;
    if (cy + ry > height) {
        cy = (area.y - area.h / 2) * height - gap - ry;
        if (cy - ry < 0) {
            cy = (area.y + area.h / 2) * height - ry;
        }
    }
    return { cx, cy, textHeight, ry };
}

function drawBadges(context: CanvasRenderingContext2D, faces: CaptionFace[], width: number, height: number): void {
    const badges = faces.map(face => {
        const box = badgeBox(face.area, width, height);
        const font = `700 ${Math.round(box.textHeight / DIGIT_HEIGHT)}px ${FONT}`;
        const label = String(face.number);
        context.font = font;
        const textWidth = context.measureText(label).width;
        return { ...box, font, label, rx: textWidth * 0.85 };
    });
    // les ovales d'abord, pour qu'un ovale ne recouvre jamais le numéro voisin
    context.save();
    context.globalAlpha = OVAL_OPACITY;
    context.fillStyle = '#ffffff';
    for (const b of badges) {
        context.beginPath();
        context.ellipse(b.cx, b.cy, b.rx, b.ry, 0, 0, 2 * Math.PI);
        context.fill();
    }
    context.restore();
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    for (const b of badges) {
        context.font = b.font;
        const baseline = b.cy + b.textHeight / 2;
        context.lineWidth = Math.max(2, b.textHeight / 10);
        context.strokeStyle = NUMBER_OUTLINE;
        context.strokeText(b.label, b.cx, baseline);
        context.fillStyle = NUMBER_COLOR;
        context.fillText(b.label, b.cx, baseline);
    }
}

interface Band {
    height: number;
    draw: (context: CanvasRenderingContext2D, top: number) => void;
}

/** Bande de légende sous la photo ; tailles proportionnelles à la largeur de la photo */
function layoutBand(measuring: CanvasRenderingContext2D, content: ReturnType<typeof caption>, width: number): Band {
    const base = Math.max(12, width / 64);
    const pad = base * 1.6;
    const lineHeight = base * 1.6;
    const maxWidth = width - 2 * pad;
    const fonts = {
        title: `700 ${Math.round(base * 1.6)}px ${FONT}`,
        subtitle: `400 ${Math.round(base)}px ${FONT}`,
        label: `700 ${Math.round(base)}px ${FONT}`,
        entry: `400 ${Math.round(base)}px ${FONT}`,
    };
    const measure = (font: string) => (text: string) => {
        measuring.font = font;
        return measuring.measureText(text).width;
    };

    type Item = { y: number; draw: (context: CanvasRenderingContext2D, top: number) => void };
    const items: Item[] = [];
    let y = pad;
    const text = (value: string, font: string, color: string, x = pad) => {
        const at = y;
        items.push({
            y: at,
            draw: (context, top) => {
                context.font = font;
                context.fillStyle = color;
                context.fillText(value, x, top + at);
            },
        });
    };

    const titleLines = content.title ? wrapEntries(content.title.split(/\s+/), measure(fonts.title), maxWidth, 0, ' ') : [];
    for (const line of titleLines) {
        text(line, fonts.title, INK);
        y += base * 2.1;
    }
    if (content.subtitle) {
        text(content.subtitle, fonts.subtitle, MUTED);
        y += lineHeight;
    }
    if (titleLines.length || content.subtitle) {
        y += base * 0.8;
    }
    for (const row of content.rows) {
        const label = row.label ? `${row.label} : ` : '';
        const indent = label ? measure(fonts.label)(label) : 0;
        const lines = wrapEntries(row.entries, measure(fonts.entry), maxWidth, indent);
        lines.forEach((line, i) => {
            if (i === 0 && label) {
                text(label, fonts.label, INK);
            }
            text(line, fonts.entry, INK, pad + (i === 0 ? indent : 0));
            y += lineHeight;
        });
        y += base * 0.6;
    }
    const height = Math.ceil(y + pad - base * 0.6);
    return {
        height,
        draw: (context, top) => {
            context.textAlign = 'left';
            context.textBaseline = 'top';
            for (const item of items) {
                item.draw(context, top);
            }
        },
    };
}
