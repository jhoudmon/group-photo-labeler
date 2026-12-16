// Relais de consultation (faceDetector, consultation.py) : le partage Immich est lu par le serveur, jamais par le
// navigateur. Chaque demande porte le partage (clé ou nom court) et, pour un partage protégé, le jeton rendu par la
// vérification du mot de passe : dans le corps de la requête, jamais dans l'adresse.

import { readBlocks, type PhotoMetadata } from '../metadata';
import { fuseFaces, immichFace, type ImmichFace, type RelayedFace } from '../domain/immichFaces';
import { toDisplay } from '../domain/orientation';

/** Partage Immich : clé d'un lien /share/…, nom court d'un lien /s/…, ou lien collé (fabrication) */
export type ShareRef = { cle: string } | { slug: string } | { lien: string };

/** Cas de refus rendus par le relais ; « trop-d-essais » : limite de nginx, « reseau » : relais injoignable */
export type RefusalCode =
    | 'pas-un-lien' | 'lien-expire' | 'mot-de-passe' | 'mot-de-passe-faux' | 'trop-de-photos' | 'telechargement'
    | 'photo-introuvable' | 'format' | 'indisponible' | 'trop-d-essais' | 'reseau'
    // suggestions des visiteurs
    | 'photo-absente' | 'visage-absent' | 'nom-manquant' | 'trop-long' | 'trop-de-suggestions' | 'suggestion-traitee'
    | 'demande';

export class RelayError extends Error {
    constructor(readonly code: RefusalCode, message: string) {
        super(message);
    }
}

export interface ShareDetails {
    partage: { cle: string } | { slug: string };
    type: 'album' | 'photos';
    titre: string | null;
    expiration: string | null;
    protege: boolean;
    telechargement: boolean;
    photos: string[];
}

/** Photo du partage qui a des visages, d'Immich ou de l'outil */
export interface FacesPhoto {
    id: string;
    /** Données de l'outil dans la photo (vides si elle n'en a pas ou s'ils sont illisibles) */
    metadata: PhotoMetadata;
    /** Visages reconnus par Immich, qui fait foi ; fusionnés avec ceux de l'outil à l'ouverture */
    immich: ImmichFace[];
    /** Visages montrés, et combien sont nommés */
    faces: number;
    named: number;
    /** Titre : la description d'Immich (sans ses adresses web), sinon le titre enregistré dans la photo ; vide sans */
    title: string;
}

const NO_METADATA: PhotoMetadata = { title: '', date: '', location: { sublocation: '', city: '', country: '' }, faces: [] };

const KNOWN_CODES: RefusalCode[] = [
    'pas-un-lien', 'lien-expire', 'mot-de-passe', 'mot-de-passe-faux', 'trop-de-photos', 'telechargement',
    'photo-introuvable', 'format', 'indisponible', 'photo-absente', 'visage-absent', 'nom-manquant', 'trop-long',
    'trop-de-suggestions', 'suggestion-traitee', 'demande',
];

/** Lot de photos dont le relais lit les blocs XMP en une demande */
export const XMP_BATCH = 50;

export class Relay {
    constructor(private readonly address: string, private readonly share: ShareRef, private token?: string) {}

    withToken(token: string): Relay {
        return new Relay(this.address, this.share, token);
    }

    private async post(path: string, body: Record<string, unknown> = {}, tooMany = 'Trop d’essais. Réessayez dans une minute.'): Promise<Response> {
        let response: Response;
        try {
            response = await fetch(`${this.address}/${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ partage: this.share, ...(this.token ? { jeton: this.token } : {}), ...body }),
                credentials: 'same-origin',
                redirect: 'error',
                referrerPolicy: 'no-referrer',
            });
        } catch {
            throw new RelayError('reseau', 'Le serveur ne répond pas.');
        }
        if (response.ok) {
            return response;
        }
        if (response.status === 429) {
            throw new RelayError('trop-d-essais', tooMany);
        }
        const refusal = await response.json().catch(() => undefined);
        const code = KNOWN_CODES.find(c => c === refusal?.code) ?? 'indisponible';
        throw new RelayError(code, typeof refusal?.message === 'string' ? refusal.message : `Le serveur a répondu ${response.status}.`);
    }

    async details(): Promise<ShareDetails> {
        return (await this.post('partage')).json();
    }

    /** Vérifie le mot de passe ; rend le jeton qui ouvre le partage */
    async signIn(password: string): Promise<string> {
        const body = await (await this.post('connexion', { motDePasse: password })).json();
        return body.jeton;
    }

    /**
     * Photos du partage qui ont au moins un visage (Immich ou outil), dans l'ordre du partage. Le relais ne renvoie
     * que les blocs XMP et les visages d'Immich ; ils sont lus et fusionnés ici, avec les règles de l'outil.
     * `progress` : photos lues, sur le total.
     */
    async photosWithFaces(ids: string[], progress?: (done: number, total: number) => void): Promise<FacesPhoto[]> {
        const found: FacesPhoto[] = [];
        for (let start = 0; start < ids.length; start += XMP_BATCH) {
            const body = await (await this.post('xmp', { photos: ids.slice(start, start + XMP_BATCH) })).json();
            for (const photo of body.photos as RelayedXmp[]) {
                const read = photo.lisible && photo.format ? readRelayed(photo.format, photo.blocs ?? []) : undefined;
                const metadata = read?.metadata ?? NO_METADATA;
                const immich = (photo.visages ?? []).map(immichFace);
                const orientation = photo.orientation ?? read?.orientation ?? 1;
                const shown = fuseFaces(metadata.faces.map(f => ({ ...f, area: toDisplay(f.area, orientation) })), immich);
                // Photo illisible (format que l'outil n'ouvre pas, comme le HEIC des téléphones) : écartée, ses visages
                // d'Immich ne pourraient pas être montrés sur elle
                if (shown.length > 0 && photo.lisible) {
                    found.push({
                        id: photo.id, metadata, immich, faces: shown.length,
                        named: shown.filter(f => f.name.trim() !== '').length,
                        title: (photo.titre ?? '').trim() || metadata.title.trim(),
                    });
                }
            }
            progress?.(Math.min(start + XMP_BATCH, ids.length), ids.length);
        }
        return found;
    }

    async thumbnail(id: string): Promise<Blob> {
        return (await this.post('vignette', { photos: [id] })).blob();
    }

    async original(id: string): Promise<Uint8Array> {
        return new Uint8Array(await (await this.post('photo', { photos: [id] })).arrayBuffer());
    }

    // ---------- suggestions des visiteurs ----------

    /** Le brouillon envoyé d'un coup : toutes les propositions sont gardées, ou aucune (la raison du refus est rendue) */
    async sendSuggestions(visitor: string, author: string, proposals: ProposalToSend[]): Promise<SentSuggestion[]> {
        const response = await this.post('suggestions/envoyer', { visiteur: visitor, auteur: author, propositions: proposals },
            'Trop d’envois depuis cette connexion. Réessayez dans une heure : vos propositions restent prêtes.');
        return (await response.json()).suggestions;
    }

    /** Propositions de ce visiteur encore en attente de relecture, sur ce partage */
    async mySuggestions(visitor: string): Promise<SentSuggestion[]> {
        return (await (await this.post('suggestions/miennes', { visiteur: visitor })).json()).suggestions;
    }

    async changeSuggestion(visitor: string, id: string, name: string, comment: string): Promise<SentSuggestion> {
        const response = await this.post('suggestions/modifier', { visiteur: visitor, id, nom: name, commentaire: comment },
            'Trop de modifications depuis cette connexion. Réessayez dans une heure.');
        return (await response.json()).suggestion;
    }

    async withdrawSuggestion(visitor: string, id: string): Promise<void> {
        await this.post('suggestions/retirer', { visiteur: visitor, id },
            'Trop de modifications depuis cette connexion. Réessayez dans une heure.');
    }
}

/** Proposition envoyée : un visage d'Immich (`visage`) ou un visage signalé (`cadre`) */
export interface ProposalToSend {
    photo: string;
    visage?: string;
    cadre?: { x: number; y: number; largeur: number; hauteur: number };
    nom: string;
    commentaire: string;
}

/** Proposition envoyée, en attente de relecture */
export interface SentSuggestion {
    id: string;
    photo: string;
    visage: string | null;
    sorte: 'nommer' | 'autre-nom' | 'signaler';
    cadre: { x: number; y: number; largeur: number; hauteur: number };
    nom: string;
    commentaire: string;
    cree: string;
}

interface RelayedXmp {
    id: string;
    lisible: boolean;
    format?: 'jpeg' | 'png';
    /** Orientation EXIF (JPEG) ; celle d'un PNG est dans son XMP */
    orientation?: number | null;
    blocs?: string[];
    visages?: RelayedFace[];
    /** Titre tiré de la description d'Immich */
    titre?: string;
}

function readRelayed(format: 'jpeg' | 'png', blocks: string[]): { metadata: PhotoMetadata; orientation?: number } | undefined {
    try {
        return readBlocks(format, blocks.map(fromBase64));
    } catch {
        return undefined; // données illisibles : seuls comptent les visages d'Immich
    }
}

function fromBase64(text: string): Uint8Array {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

// ---------- lien de consultation ----------

/** Fin du lien de consultation (après « # ») : la clé telle quelle, ou « s/ » et le nom court */
export function linkFragment(share: { cle: string } | { slug: string }): string {
    return 'cle' in share ? share.cle : `s/${encodeURIComponent(share.slug)}`;
}

/** Partage désigné par la fin du lien ; undefined si elle n'en désigne pas */
export function shareFromFragment(hash: string): { cle: string } | { slug: string } | undefined {
    const fragment = hash.replace(/^#/, '');
    if (/^[A-Za-z0-9_-]{1,200}$/.test(fragment)) {
        return { cle: fragment };
    }
    const slug = /^s\/(.{1,600})$/.exec(fragment);
    if (slug) {
        try {
            const value = decodeURIComponent(slug[1]);
            return /^[A-Za-z0-9._~-]{1,200}$/.test(value) ? { slug: value } : undefined;
        } catch {
            return undefined;
        }
    }
    return undefined;
}

/** Adresse de la page de consultation, au même site que l'outil */
export const CONSULTATION_PAGE = '/voir';
