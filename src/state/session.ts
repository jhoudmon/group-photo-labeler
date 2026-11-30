// Photo ouverte : données en cours de modification, dans le repère de l'image affichée

import { reactive } from 'vue';
import { readPhoto, writePhoto, type Area, type Face, type PhotoInfo, type PhotoMetadata } from '../metadata';
import { formatDateInput, parseDateInput } from '../domain/date';
import { newFaces } from '../domain/merge';
import { completeNumbering, inferRows, nextFreeNumber } from '../domain/numbering';
import { toDisplay, toStored } from '../domain/orientation';
import { NameMemory } from '../domain/names';

export interface EditFace {
    id: number;
    /** Zone normalisée dans l'image affichée (après orientation) */
    area: Area;
    name: string;
    number: number;
    row?: number;
    link: string;
    source?: string;
}

export interface OpenedFile {
    name: string;
    bytes: Uint8Array;
    /** Fichier remplaçable sur place (Chrome, Edge) */
    handle?: FileSystemFileHandle;
}

let nextId = 1;

export const names = new NameMemory();

export const session = reactive({
    file: undefined as OpenedFile | undefined,
    info: undefined as PhotoInfo | undefined,
    url: '',
    /** Dimensions de l'image affichée, en pixels */
    width: 0,
    height: 0,
    title: '',
    /** Date telle que saisie (jour, mois ou année) */
    dateInput: '',
    /** Date XMP lue dans la photo, gardée telle quelle (heure comprise) tant que la saisie ne change pas */
    originalDate: '',
    location: { sublocation: '', city: '', country: '' },
    faces: [] as EditFace[],
    dirty: false,
});

/** Ouvre une photo ; lève une erreur lisible si le fichier n'est pas exploitable */
export async function openPhoto(file: OpenedFile): Promise<void> {
    const photo = readPhoto(file.bytes);
    const type = photo.info.format === 'png' ? 'image/png' : 'image/jpeg';
    const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type }));
    const image = new Image();
    image.src = url;
    try {
        await image.decode();
    } catch {
        URL.revokeObjectURL(url);
        throw new Error('Le navigateur ne parvient pas à afficher cette photo.');
    }
    if (session.url) {
        URL.revokeObjectURL(session.url);
    }
    const { metadata, info } = photo;
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const faces = completeNumbering(
        metadata.faces.map(face => ({ ...face, area: toDisplay(face.area, info.orientation) })),
        width,
        height,
    );
    const date = metadata.date || info.cameraDate || '';
    Object.assign(session, {
        file,
        info,
        url,
        width,
        height,
        title: metadata.title,
        dateInput: formatDateInput(date),
        originalDate: date,
        location: { ...metadata.location },
        faces: faces.map(toEditFace),
        // Des numéros complétés sont une modification à enregistrer ; la date reprise de l'appareil, non :
        // elle ne sera écrite que si l'on enregistre pour une autre raison
        dirty: faces.some((f, i) => f.number !== metadata.faces[i].number || f.row !== metadata.faces[i].row),
    });
}

function toEditFace(face: Face): EditFace {
    return {
        id: nextId++,
        area: face.area,
        name: face.name,
        number: face.number ?? 0,
        row: face.row,
        link: face.link ?? '',
        source: face.source,
    };
}

export function closePhoto(): void {
    if (session.url) {
        URL.revokeObjectURL(session.url);
    }
    Object.assign(session, { file: undefined, info: undefined, url: '', faces: [], dirty: false });
}

export function changed(): void {
    session.dirty = true;
}

/** Date XMP de la saisie ; message si elle est mal écrite */
export function dateValue(): { ok: true; xmp: string } | { ok: false; message: string } {
    if (session.dateInput === formatDateInput(session.originalDate)) {
        return { ok: true, xmp: session.originalDate };
    }
    return parseDateInput(session.dateInput);
}

/** Données à écrire dans la photo, zones dans le repère de l'image enregistrée */
export function metadata(): PhotoMetadata {
    return metadataFor(session.info?.orientation ?? 1);
}

/** Mêmes données, zones dans le repère de l'image affichée : celui d'une image exportée, redessinée droite */
export function displayMetadata(): PhotoMetadata {
    return metadataFor(1);
}

function metadataFor(orientation: number): PhotoMetadata {
    const date = dateValue();
    if (!date.ok) {
        throw new Error(date.message);
    }
    return {
        title: session.title,
        date: date.xmp,
        location: { ...session.location },
        faces: session.faces.map(face => ({
            area: toStored(face.area, orientation),
            name: face.name,
            number: face.number,
            row: face.row,
            link: face.link || undefined,
            source: face.source,
        })),
    };
}

/** Contenu du fichier enregistré */
export function savedBytes(): Uint8Array {
    if (!session.file) {
        throw new Error('Aucune photo ouverte.');
    }
    return writePhoto(session.file.bytes, metadata());
}

export function markSaved(bytes: Uint8Array): void {
    if (session.file) {
        session.file.bytes = bytes;
    }
    session.dirty = false;
}

/** Taille d'un nouveau cadre : la moyenne des visages présents, sinon un carré de 8 % du petit côté */
function defaultSize(): { w: number; h: number } {
    if (session.faces.length > 0) {
        const n = session.faces.length;
        return {
            w: session.faces.reduce((s, f) => s + f.area.w, 0) / n,
            h: session.faces.reduce((s, f) => s + f.area.h, 0) / n,
        };
    }
    const side = 0.08 * Math.min(session.width, session.height);
    return { w: side / session.width, h: side / session.height };
}

export function addFace(at: { x: number; y: number }, size?: { w: number; h: number }): EditFace {
    const { w, h } = size ?? defaultSize();
    const face: EditFace = {
        id: nextId++,
        area: { x: clamp(at.x, w / 2), y: clamp(at.y, h / 2), w, h },
        name: '',
        number: nextFreeNumber(session.faces),
        link: '',
    };
    session.faces.push(face);
    assignRows();
    changed();
    return session.faces[session.faces.length - 1];
}

/** Rangs déduits en gardant ceux déjà connus : un visage ajouté reçoit tout de suite le rang de ses voisins */
function assignRows(): void {
    const rowOf = inferRows(session.faces.map(f => f.area), session.faces.map(f => f.row), session.width, session.height);
    session.faces.forEach((face, i) => (face.row = rowOf[i] + 1));
}

function clamp(center: number, half: number): number {
    return Math.min(1 - half, Math.max(half, center));
}

export function moveFace(face: EditFace, area: Area): void {
    const w = Math.min(1, Math.max(0.002, area.w));
    const h = Math.min(1, Math.max(0.002, area.h));
    face.area = { x: clamp(area.x, w / 2), y: clamp(area.y, h / 2), w, h };
    changed();
}

export function removeFace(face: EditFace): void {
    session.faces = session.faces.filter(f => f.id !== face.id);
    changed();
}

export function updateFace(face: EditFace, name: string, link: string): void {
    if (face.name !== name.trim() || face.link !== link.trim()) {
        face.name = name.trim();
        face.link = link.trim();
        changed();
    }
    names.remember(face.name, face.link);
}

/** Visage suivant sans nom, dans l'ordre des numéros, après celui-ci (puis depuis le début) */
export function nextUnnamed(after?: EditFace): EditFace | undefined {
    const unnamed = session.faces.filter(f => !f.name && f.id !== after?.id).sort((a, b) => a.number - b.number);
    if (!after) {
        return unnamed[0];
    }
    return unnamed.find(f => f.number > after.number) ?? unnamed[0];
}

/** Ajoute les visages d'une autre photo de la même image ; rend le nombre de visages ajoutés */
export function mergeFrom(bytes: Uint8Array): number {
    const other = readPhoto(bytes);
    const info = session.info;
    if (!info || other.info.width !== info.width || other.info.height !== info.height) {
        throw new Error('Cette photo n’a pas les mêmes dimensions : ce n’est pas la même image.');
    }
    const existing: Face[] = session.faces.map(f => ({ area: f.area, name: f.name, number: f.number, row: f.row }));
    const incoming = other.metadata.faces.map(f => ({ ...f, area: toDisplay(f.area, other.info.orientation) }));
    const added = newFaces(existing, incoming);
    if (added.length === 0) {
        return 0;
    }
    const all = completeNumbering([...existing, ...added.map(f => ({ ...f, row: undefined }))], session.width, session.height);
    session.faces.push(...all.slice(existing.length).map(toEditFace));
    all.slice(0, existing.length).forEach((f, i) => (session.faces[i].row = f.row));
    changed();
    return added.length;
}
