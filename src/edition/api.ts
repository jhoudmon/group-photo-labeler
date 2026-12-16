// Compléter les visages d'une photo d'Immich (outil en ligne, personne qui partage seulement) : adresses /edition/ de
// faceDetector (edition.py), seul à joindre Immich. Rien n'est écrit dans le fichier de la photo : les visages ajoutés
// sont créés dans Immich, les rangs corrigés gardés par faceDetector.

import { readBlocks, type PhotoMetadata } from '../metadata';
import { immichFace, matchFaces, toRelayedFrame, type ImmichFace, type RelayedFace } from '../domain/immichFaces';
import { toDisplay } from '../domain/orientation';

export type EditionCode =
    | 'pas-un-lien' | 'introuvable' | 'trop-de-photos' | 'format' | 'refuse' | 'mot-de-passe' | 'lien-expire'
    | 'indisponible' | 'reseau'
    // relecture des suggestions
    | 'rattache' | 'visage-trouve' | 'visage-absent' | 'photo-absente' | 'personne-manquante' | 'deja-relue'
    | 'suggestion-inconnue';

export class EditionError extends Error {
    constructor(readonly code: EditionCode, message: string) {
        super(message);
    }
}

const KNOWN_CODES: EditionCode[] = [
    'pas-un-lien', 'introuvable', 'trop-de-photos', 'format', 'refuse', 'mot-de-passe', 'lien-expire', 'indisponible',
    'rattache', 'visage-trouve', 'visage-absent', 'photo-absente', 'personne-manquante', 'deja-relue', 'suggestion-inconnue',
];

/** Ce que désigne un lien d'Immich ouvert : une photo, ou les photos d'un album ou d'un partage */
export interface Opened {
    type: 'photo' | 'album' | 'photos';
    titre: string | null;
    photos: string[];
}

/** Photo d'Immich lue pour la planche ou l'ouverture */
export interface EditionPhoto {
    id: string;
    /** Lisible par l'outil (JPEG ou PNG) */
    readable: boolean;
    /** Description d'Immich, sinon titre enregistré dans la photo ; vide sans */
    title: string;
    /** Données de l'outil dans le fichier (vides si illisibles) */
    metadata: PhotoMetadata;
    /** Visages d'Immich (verrouillés), avec leur rang gardé */
    immich: ImmichFace[];
    /** Visages du fichier, dans l'image redressée */
    fileFaces: PhotoMetadata['faces'];
    /** Visages du fichier absents d'Immich */
    missing: number;
}

export interface PersonFound {
    id: string;
    name: string;
    /** Mots en commun avec le nom cherché */
    common: number;
}

/** Visage à créer : cadre, et personne existante, nouvelle avec ce nom, ou (sans les deux) nouvelle sans nom */
export interface FaceToCreate {
    area: { x: number; y: number; w: number; h: number };
    person?: string;
    newName?: string;
    row?: number;
}

export interface SaveResult {
    /** personne : celle à laquelle le visage est (ou devait être) rattaché, créée au besoin même si le visage a échoué */
    faces: { ok: boolean; message?: string; personne?: string }[];
    rows: number;
}

type Area = { x: number; y: number; w: number; h: number };

/** État dans Immich du visage d'une suggestion à relire */
export interface ImmichState {
    etat: 'isole' | 'personne' | 'a-creer' | 'visage-absent' | 'photo-absente';
    visage?: string;
    cadre?: { x: number; y: number; largeur: number; hauteur: number };
    personne?: string;
    personneNom?: string;
}

export interface ReviewSuggestion {
    id: string;
    sorte: 'nommer' | 'autre-nom' | 'signaler';
    photo: string;
    visage: string | null;
    cadre: { x: number; y: number; largeur: number; hauteur: number };
    nom: string;
    commentaire: string;
    auteur: string;
    cree: string;
    etat: 'attente' | 'acceptee' | 'traitee' | 'refusee';
    traite: string | null;
    personne: string | null;
    personneNom: string | null;
    immich?: ImmichState;
}

export interface ReviewPhoto {
    id: string;
    titre?: string;
    absente?: boolean;
    suggestions: ReviewSuggestion[];
}

const NO_METADATA: PhotoMetadata = { title: '', date: '', location: { sublocation: '', city: '', country: '' }, faces: [] };

/** Photos lues par lot, comme le relais de consultation */
export const PHOTOS_BATCH = 50;

export class Edition {
    constructor(private readonly address: string) {}

    private async post(path: string, body: Record<string, unknown>): Promise<Response> {
        let response: Response;
        try {
            response = await fetch(`${this.address}/${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
                credentials: 'same-origin',
                redirect: 'error',
            });
        } catch {
            throw new EditionError('reseau', 'Le serveur ne répond pas. Vérifiez la connexion, puis réessayez.');
        }
        if (response.ok) {
            return response;
        }
        const refusal = await response.json().catch(() => undefined);
        const code = KNOWN_CODES.find(c => c === refusal?.code) ?? 'indisponible';
        const message = typeof refusal?.message === 'string' ? refusal.message : `Le serveur a répondu ${response.status}.`;
        throw new EditionError(code, message);
    }

    /** Lien d'une photo, d'un album ou d'un partage d'Immich ; `token` : jeton d'un partage protégé déjà vérifié */
    async open(link: string, token?: string): Promise<Opened> {
        return (await this.post('ouvrir', { lien: link, ...(token ? { jeton: token } : {}) })).json();
    }

    /** Photos lues par lots (`progress` : photos lues, sur le total) */
    async photos(ids: string[], progress?: (done: number, total: number) => void): Promise<EditionPhoto[]> {
        const result: EditionPhoto[] = [];
        for (let start = 0; start < ids.length; start += PHOTOS_BATCH) {
            const body = await (await this.post('visages', { photos: ids.slice(start, start + PHOTOS_BATCH) })).json();
            result.push(...(body.photos as ServedPhoto[]).map(toPhoto));
            progress?.(Math.min(start + PHOTOS_BATCH, ids.length), ids.length);
        }
        return result;
    }

    async original(id: string): Promise<Uint8Array> {
        return new Uint8Array(await (await this.post('photo', { photo: id })).arrayBuffer());
    }

    async photoThumbnail(id: string): Promise<Blob> {
        return (await this.post('vignette', { photo: id })).blob();
    }

    async personThumbnail(id: string): Promise<Blob> {
        return (await this.post('vignette', { personne: id })).blob();
    }

    /** Personnes d'Immich qui ont des mots en commun avec ce nom, les plus proches d'abord */
    async people(name: string): Promise<PersonFound[]> {
        const body = await (await this.post('personnes', { nom: name })).json();
        return (body.personnes as { id: string; nom: string; motsCommuns: number }[])
            .map(p => ({ id: p.id, name: p.nom, common: p.motsCommuns }));
    }

    // ---------- relecture des suggestions des visiteurs ----------

    async pendingSuggestions(): Promise<number> {
        return (await (await this.post('suggestions/compte', {})).json()).attente;
    }

    /** « À relire » (état de chaque visage relu dans Immich) ou historique (avec la recherche), par photo */
    async suggestions(view: 'attente' | 'historique', search = ''): Promise<ReviewPhoto[]> {
        return (await (await this.post('suggestions/liste', { vue: view, recherche: search })).json()).photos;
    }

    /** Accepte : personne existante, nouvelle avec ce nom, ou nouvelle sans nom ; cadre ajusté d'un visage signalé */
    async accept(id: string, person: { id: string } | { newName: string }, frame?: Area): Promise<ReviewSuggestion> {
        const body = await (await this.post('suggestions/accepter', {
            id, ...('id' in person ? { personne: person.id } : { nouvelle: person.newName }),
            ...(frame ? { cadre: toRelayedFrame(frame) } : {}),
        })).json();
        return body.suggestion;
    }

    async classify(id: string, state: 'traitee' | 'refusee'): Promise<ReviewSuggestion> {
        return (await (await this.post('suggestions/classer', { id, etat: state })).json()).suggestion;
    }

    async erase(id: string): Promise<void> {
        await this.post('suggestions/effacer', { id });
    }

    async suggestionThumbnail(id: string): Promise<Blob> {
        return (await this.post('suggestions/vignette', { id })).blob();
    }

    /** Crée les visages dans Immich (un échec n'arrête pas les autres) et garde les rangs corrigés */
    async save(photo: string, faces: FaceToCreate[], rows: { face: string; row: number }[]): Promise<SaveResult> {
        const body = await (await this.post('enregistrer', {
            photo,
            visages: faces.map(f => ({
                ...toRelayedFrame(f.area),
                ...(f.person ? { personne: f.person } : f.newName ? { nouvelle: f.newName } : {}),
                ...(f.row !== undefined ? { rang: f.row } : {}),
            })),
            rangs: rows.map(r => ({ visage: r.face, rang: r.row })),
        })).json();
        return { faces: body.visages, rows: body.rangs };
    }
}

interface ServedPhoto {
    id: string;
    lisible: boolean;
    format?: 'jpeg' | 'png';
    orientation?: number | null;
    blocs?: string[];
    visages?: RelayedFace[];
    titre?: string;
}

function toPhoto(served: ServedPhoto): EditionPhoto {
    let read: { metadata: PhotoMetadata; orientation?: number } | undefined;
    if (served.lisible && served.format) {
        try {
            read = readBlocks(served.format, (served.blocs ?? []).map(fromBase64));
        } catch {
            read = undefined; // données illisibles : seuls comptent les visages d'Immich
        }
    }
    const metadata = read?.metadata ?? NO_METADATA;
    const orientation = served.orientation ?? read?.orientation ?? 1;
    const fileFaces = metadata.faces.map(f => ({ ...f, area: toDisplay(f.area, orientation) }));
    const immich = (served.visages ?? []).map(immichFace);
    const matched = new Set(matchFaces(fileFaces, immich).values());
    return {
        id: served.id,
        readable: served.lisible,
        title: (served.titre ?? '').trim() || metadata.title.trim(),
        metadata,
        immich,
        fileFaces,
        missing: fileFaces.filter((_, i) => !matched.has(i)).length,
    };
}

function fromBase64(text: string): Uint8Array {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}
