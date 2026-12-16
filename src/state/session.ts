// Photo ouverte : données en cours de modification, dans le repère de l'image affichée

import { reactive } from 'vue';
import { readPhoto, writePhoto, type Area, type Face, type PhotoInfo, type PhotoMetadata } from '../metadata';
import { formatDateInput, parseDateInput } from '../domain/date';
import { newFaces } from '../domain/merge';
import { completeNumbering, inferRows, nextFreeNumber } from '../domain/numbering';
import { numberingFromRows } from '../domain/renumbering';
import { fuseFaces, matchFaces, type FusedFace, type ImmichFace } from '../domain/immichFaces';
import { toDisplay, toStored } from '../domain/orientation';
import { NameMemory } from '../domain/names';
import { frameSizeAt } from '../domain/frameSize';

export interface EditFace {
    id: number;
    /** Zone normalisée dans l'image affichée (après orientation) */
    area: Area;
    name: string;
    number: number;
    row?: number;
    link: string;
    source?: string;
    /** Visage reconnu par Immich (consultation) : son identifiant dans Immich */
    immichId?: string;
    /** Photo d'Immich ouverte dans l'outil : visage d'Immich, cadre et nom verrouillés (seul son rang se corrige) */
    locked?: boolean;
    /** Nom du même visage enregistré dans le fichier : indice près d'un visage d'Immich, recherche préremplie sinon */
    fileName?: string;
    /** Visage ajouté venu du fichier (absent d'Immich) */
    fromFile?: boolean;
    /** Visage ajouté, à créer dans Immich : personne choisie (existante, ou nouvelle avec ce nom) ; sans choix, une
     *  nouvelle personne sans nom */
    person?: PersonChoice;
    /** Échec de sa création dans Immich, au dernier enregistrement */
    error?: string;
    /**
     * Consultation : visage signalé par le visiteur, absent d'Immich (« nouveau » : en cours de tracé ; « brouillon » :
     * dans ses propositions ; « envoyé » : en attente de relecture, figé). Ni numéroté, ni exporté, ni compté.
     */
    suggestion?: { kind: 'new' | 'draft' | 'sent'; key: string };
}

export type PersonChoice = { id: string; name: string } | { newName: string };

/** Photo d'Immich ouverte dans l'outil (« Compléter les visages ») */
export interface ImmichPhoto {
    /** Identifiant de la photo dans Immich */
    photo: string;
    /**
     * Rangs revus par « Rangs… » : tous les rangs de la photo sont alors gardés (un rang n'a de sens que rapporté aux
     * autres : un visage ajouté en haut décale tous les numéros de rang sans rien changer)
     */
    rowsTouched: boolean;
    /** Visages d'Immich changés de rang à la main, pour le dire (« 2 rangs ») */
    moved: string[];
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
    /** Photo d'Immich ouverte dans l'outil ; absente pour un fichier ou en consultation */
    immich: undefined as ImmichPhoto | undefined,
});

/**
 * Ouvre une photo ; lève une erreur lisible si le fichier n'est pas exploitable. `immich` (consultation) : visages
 * reconnus par Immich, qui fait foi ; fusionnés avec ceux de la photo, tous numérotés par rangs.
 */
export async function openPhoto(file: OpenedFile, immich: ImmichFace[] = []): Promise<void> {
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
    const shown = metadata.faces.map(face => ({ ...face, area: toDisplay(face.area, info.orientation) }));
    const faces: FusedFace[] = immich.length > 0 ? numberedByRows(fuseFaces(shown, immich), width, height)
        : completeNumbering(shown, width, height);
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
        dirty: immich.length === 0
            && faces.some((f, i) => f.number !== metadata.faces[i].number || f.row !== metadata.faces[i].row),
    });
}

/** Numéros par rangs : rangs gardés (corrigés dans l'outil) repris, les autres calculés */
function numberedByRows<T extends { area: Area; row?: number }>(faces: T[], width: number, height: number): (Omit<T, 'number' | 'row'> & { number: number; row: number })[] {
    const areas = faces.map(f => f.area);
    const rowOf = inferRows(areas, faces.map(f => f.row === undefined ? undefined : f.row - 1), width, height);
    const numbers = numberingFromRows(areas, rowOf);
    return faces.map((face, i) => ({ ...face, ...numbers[i] }));
}

/**
 * Ouvre une photo d'Immich pour en compléter les visages. Les visages d'Immich sont verrouillés ; un visage du fichier
 * qui désigne le même visage n'apporte que son nom, en indice ; un visage du fichier absent d'Immich (sauf ceux retirés
 * dans cette session) devient un visage ajouté, à enregistrer, sa recherche de personne préremplie par son nom ;
 * `pending` : visages ajoutés gardés d'un enregistrement précédent (échecs). Numéros par rangs. `title` : la description
 * d'Immich, sinon le titre du fichier.
 */
export async function openImmichPhoto(
    file: OpenedFile, photo: string, immich: ImmichFace[], title: string, pending: EditFace[] = [],
): Promise<void> {
    await openPhoto(file);
    applyImmichFaces(photo, immich, title, pending);
}

/**
 * Visages d'une photo d'Immich déjà affichée (ouverture, ou relecture après un enregistrement, sans recharger l'image) :
 * ceux d'Immich, les visages ajoutés gardés (`pending`) et ceux du fichier qu'Immich n'a pas
 */
export function applyImmichFaces(photo: string, immich: ImmichFace[], title: string, pending: EditFace[] = []): void {
    const read = readPhoto(session.file!.bytes);
    const shown = read.metadata.faces.map(f => ({ ...f, area: toDisplay(f.area, read.info.orientation) }));
    const toolFor = matchFaces(shown, immich);
    const matched = new Set(toolFor.values());
    const dismissedHere = dismissed.get(photo) ?? [];
    const fromFile = shown.filter((face, t) => !matched.has(t) && !dismissedHere.some(d => sameArea(d, face.area))
        && !pending.some(p => sameArea(p.area, face.area)));
    const faces: EditFace[] = [
        ...immich.map((face, i): EditFace => ({
            id: nextId++, area: face.area, name: face.name.trim(), number: 0, row: face.row, link: '',
            immichId: face.id, locked: true, fileName: toolFor.has(i) ? shown[toolFor.get(i)!].name.trim() || undefined : undefined,
        })),
        ...pending.map(face => ({ ...face, id: nextId++, row: undefined })),
        ...fromFile.map((face): EditFace => ({
            id: nextId++, area: face.area, name: '', number: 0, link: '', fileName: face.name.trim() || undefined, fromFile: true,
        })),
    ];
    const numbered = numberedByRows(faces.map(f => ({ area: f.area, row: f.row })), session.width, session.height);
    faces.forEach((face, i) => Object.assign(face, { number: numbered[i].number, row: numbered[i].row }));
    Object.assign(session, {
        title: title.trim() || read.metadata.title,
        faces,
        immich: {
            photo,
            rowsTouched: false,
            moved: [],
        },
    });
    session.dirty = faces.some(f => !f.locked);
}

/** Visages du fichier retirés dans cette session, par photo d'Immich : ils ne reviennent pas après un enregistrement */
const dismissed = new Map<string, Area[]>();

function sameArea(a: Area, b: Area): boolean {
    return Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.w - b.w) < 1e-6 && Math.abs(a.h - b.h) < 1e-6;
}

/** Ce que l'enregistrement dans Immich écrira : visages à créer, rangs corrigés */
export function immichChanges(): { faces: EditFace[]; rows: { face: EditFace; row: number }[]; moved: number } {
    const context = session.immich;
    if (!context) {
        return { faces: [], rows: [], moved: 0 };
    }
    const faces = session.faces.filter(f => !f.locked);
    const rows = !context.rowsTouched ? [] : session.faces
        .filter(f => f.locked && f.immichId && f.row !== undefined)
        .map(face => ({ face, row: face.row! }));
    return { faces, rows, moved: context.moved.length };
}

/** Numéros toujours par rangs sur une photo d'Immich (ils ne sont gardés nulle part) */
function settleImmichNumbers(): void {
    const numbered = numberedByRows(session.faces.map(f => ({ area: f.area, name: f.name, row: f.row })), session.width, session.height);
    session.faces.forEach((face, i) => Object.assign(face, { number: numbered[i].number, row: numbered[i].row }));
}

function settleImmichDirty(): void {
    const { faces, moved } = immichChanges();
    session.dirty = faces.length > 0 || moved > 0;
}

function toEditFace(face: FusedFace): EditFace {
    return {
        id: nextId++,
        area: face.area,
        name: face.name,
        number: face.number ?? 0,
        row: face.row,
        link: face.link ?? '',
        source: face.source,
        immichId: face.immichId,
    };
}

export function closePhoto(): void {
    if (session.url) {
        URL.revokeObjectURL(session.url);
    }
    Object.assign(session, { file: undefined, info: undefined, url: '', faces: [], dirty: false, immich: undefined });
}

export function changed(): void {
    if (session.immich) {
        settleImmichDirty();
    } else {
        session.dirty = true;
    }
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

export function addFace(at: { x: number; y: number }, size?: { w: number; h: number }): EditFace {
    const { w, h } = size ?? frameSizeAt(at, session.faces.map(f => f.area), session.width, session.height);
    const face: EditFace = {
        id: nextId++,
        area: { x: clamp(at.x, w / 2), y: clamp(at.y, h / 2), w, h },
        name: '',
        number: nextFreeNumber(session.faces),
        link: '',
    };
    session.faces.push(face);
    if (session.immich) {
        face.row = undefined;
        settleImmichNumbers();
    } else {
        assignRows();
    }
    changed();
    return session.faces[session.faces.length - 1];
}

/** Visages de la photo, sans les visages signalés par le visiteur (consultation) */
export function photoFaces(): EditFace[] {
    return session.faces.filter(f => !f.suggestion);
}

/** Consultation : visage signalé par le visiteur, posé à un endroit (taille des voisins), sans numéro */
export function addSignalledFace(at: { x: number; y: number }, area?: Area, suggestion: EditFace['suggestion'] = { kind: 'new', key: '' }): EditFace {
    const { w, h } = area ?? frameSizeAt(at, photoFaces().map(f => f.area), session.width, session.height);
    const face: EditFace = {
        id: nextId++,
        area: area ?? { x: clamp(at.x, w / 2), y: clamp(at.y, h / 2), w, h },
        name: '',
        number: 0,
        link: '',
        suggestion,
        locked: suggestion?.kind === 'sent',
    };
    session.faces.push(face);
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
    if (face.locked) {
        return;
    }
    const w = Math.min(1, Math.max(0.002, area.w));
    const h = Math.min(1, Math.max(0.002, area.h));
    face.area = { x: clamp(area.x, w / 2), y: clamp(area.y, h / 2), w, h };
    changed();
}

export function removeFace(face: EditFace): void {
    if (face.locked) {
        return;
    }
    if (session.immich && face.fromFile) {
        dismissed.set(session.immich.photo, [...(dismissed.get(session.immich.photo) ?? []), face.area]);
    }
    session.faces = session.faces.filter(f => f.id !== face.id);
    if (session.immich) {
        settleImmichNumbers();
    }
    changed();
}

/** Personne choisie pour un visage ajouté sur une photo d'Immich ; undefined : nouvelle personne sans nom */
export function choosePerson(face: EditFace, person: PersonChoice | undefined): void {
    if (face.locked) {
        return;
    }
    face.person = person;
    face.name = person ? ('id' in person ? person.name : person.newName) : '';
    face.error = undefined;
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
    return addNewFaces(other.metadata.faces.map(f => ({ ...f, area: toDisplay(f.area, other.info.orientation) })));
}

/**
 * Ajoute les seuls visages qui ne recouvrent aucun cadre (autre photo, détection), avec les numéros libres suivants et
 * leur rang ; rend le nombre de visages ajoutés. Zones dans le repère de l'image affichée.
 */
export function addNewFaces(incoming: Face[]): number {
    const existing: Face[] = session.faces.map(f => ({ area: f.area, name: f.name, number: f.number, row: f.row }));
    const added = newFaces(existing, incoming);
    if (added.length === 0) {
        return 0;
    }
    const all = completeNumbering([...existing, ...added.map(f => ({ ...f, row: undefined }))], session.width, session.height);
    session.faces.push(...all.slice(existing.length).map(toEditFace));
    if (session.immich) {
        // les visages trouvés n'ont pas de nom : sur une photo d'Immich, une personne se choisit dans Immich
        session.faces.slice(existing.length).forEach(face => (Object.assign(face, { name: '', row: undefined })));
        settleImmichNumbers();
    } else {
        all.slice(0, existing.length).forEach((f, i) => (session.faces[i].row = f.row));
    }
    changed();
    return added.length;
}
