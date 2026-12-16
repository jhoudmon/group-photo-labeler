// Compléter les visages d'une photo d'Immich : enchaînement des écrans (ouvrir un lien, planche d'un album ou d'un
// partage, photo ouverte, enregistrement), pour l'outil en ligne de la personne qui partage.

import { reactive } from 'vue';
import { online } from '../online';
import { applyImmichFaces, immichChanges, openImmichPhoto, session, type EditFace } from '../state/session';
import { Edition, EditionError, type EditionPhoto, type SaveResult } from './api';

export const edition: Edition | undefined = online?.edition ? new Edition(online.edition) : undefined;

export interface BoardPhoto {
    photo: EditionPhoto;
    /** Vignette (adresse d'un blob), dès qu'elle est arrivée */
    thumbnail?: string;
    /** Enregistrée dans Immich pendant cette session */
    completed?: boolean;
}

export const flow = reactive({
    /** Planche d'un album ou d'un partage ; absente pour une photo ouverte seule */
    board: undefined as undefined | {
        title: string;
        /** Photos lues, sur le total (lecture en cours) */
        progress: string;
        loading: boolean;
        photos: BoardPhoto[];
        error?: string;
    },
    /** Photo d'Immich en cours d'ouverture */
    opening: undefined as string | undefined,
});

let loadId = 0;

/** Visages montrés sur la planche : ceux d'Immich, et ceux du fichier qu'Immich n'a pas */
export function hasFaces(photo: EditionPhoto): boolean {
    return photo.readable && (photo.immich.length > 0 || photo.missing > 0);
}

/** Ouvre un lien d'Immich : la photo directement, ou la planche des photos qui ont des visages */
export async function openLink(link: string, token?: string): Promise<'photo' | 'board'> {
    const opened = await edition!.open(link, token);
    if (opened.type === 'photo') {
        const [photo] = await edition!.photos(opened.photos);
        if (!photo?.readable) {
            throw new EditionError('format', 'Cette photo ne peut pas être ouverte dans l’outil (JPEG ou PNG seulement).');
        }
        closeBoard();
        await openFromImmich(photo);
        return 'photo';
    }
    const current = ++loadId;
    revokeThumbnails();
    flow.board = { title: opened.titre || 'Photos partagées', progress: '', loading: true, photos: [] };
    loadBoard(opened.photos, current);
    return 'board';
}

async function loadBoard(ids: string[], current: number): Promise<void> {
    const board = flow.board!;
    try {
        const photos = await edition!.photos(ids, (done, total) => {
            if (current === loadId) {
                board.progress = total > 1 ? `${done} photos lues sur ${total}` : '';
            }
        });
        if (current !== loadId) {
            return;
        }
        board.photos = photos.filter(hasFaces).map(photo => ({ photo }));
        board.loading = false;
        for (const item of board.photos) {
            if (current !== loadId) {
                return;
            }
            try {
                item.thumbnail = URL.createObjectURL(await edition!.photoThumbnail(item.photo.id));
            } catch {
                // vignette manquante : cadre vide
            }
        }
    } catch (error) {
        if (current === loadId) {
            board.loading = false;
            board.error = error instanceof Error ? error.message : String(error);
        }
    }
}

function revokeThumbnails(): void {
    for (const item of flow.board?.photos ?? []) {
        if (item.thumbnail) {
            URL.revokeObjectURL(item.thumbnail);
        }
    }
}

export function closeBoard(): void {
    loadId++;
    revokeThumbnails();
    flow.board = undefined;
}

/** Ouvre une photo d'Immich (original relu, visages d'Immich et rangs gardés) */
export async function openFromImmich(photo: EditionPhoto, pending: EditFace[] = []): Promise<void> {
    flow.opening = photo.id;
    try {
        const bytes = await edition!.original(photo.id);
        await openImmichPhoto({ name: fileName(photo.title), bytes }, photo.id, photo.immich, photo.title, pending);
    } finally {
        flow.opening = undefined;
    }
}

/** Nom des exports : le titre, sinon « photo-de-groupe » */
function fileName(title: string): string {
    const stem = title.normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60);
    return `${stem || 'photo-de-groupe'}.jpg`;
}

/**
 * Enregistre dans Immich ce qui a changé : les visages ajoutés (chacun avec sa personne) et les rangs corrigés, puis
 * relit la photo ; un visage dont la création a échoué reste à enregistrer, avec la raison.
 */
export async function saveToImmich(): Promise<SaveResult> {
    const context = session.immich!;
    const { faces, rows } = immichChanges();
    const result = await edition!.save(context.photo, faces.map(face => ({
        area: face.area,
        ...(face.person && 'id' in face.person ? { person: face.person.id } : {}),
        ...(face.person && 'newName' in face.person ? { newName: face.person.newName } : {}),
        ...(context.rowsTouched && face.row !== undefined ? { row: face.row } : {}),
    })), rows.map(r => ({ face: r.face.immichId!, row: r.row })));
    const failed = faces
        .map((face, i) => ({ face, outcome: result.faces[i] }))
        .filter(({ outcome }) => !outcome?.ok)
        .map(({ face, outcome }) => ({
            ...face,
            // personne créée avant l'échec du visage : le nouvel essai la reprend, sans créer un doublon vide
            ...(outcome?.personne && !(face.person && 'id' in face.person)
                ? { person: { id: outcome.personne, name: face.person && 'newName' in face.person ? face.person.newName : '' } }
                : {}),
            error: outcome?.message ?? 'Échec de l’enregistrement.',
        }));
    const [photo] = await edition!.photos([context.photo]);
    const item = flow.board?.photos.find(p => p.photo.id === context.photo);
    if (item && photo) {
        item.photo = photo;
        item.completed = failed.length === 0;
    }
    if (photo && session.immich?.photo === photo.id) {
        // même image : relue sans la recharger (la fenêtre du compte rendu reste ouverte)
        applyImmichFaces(photo.id, photo.immich, photo.title, failed);
    }
    return result;
}
