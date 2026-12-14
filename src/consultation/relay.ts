// Relais de consultation (faceDetector, consultation.py) : le partage Immich est lu par le serveur, jamais par le
// navigateur. Chaque demande porte le partage (clé ou nom court) et, pour un partage protégé, le jeton rendu par la
// vérification du mot de passe : dans le corps de la requête, jamais dans l'adresse.

import { readMetadataBlocks, type PhotoMetadata } from '../metadata';

/** Partage Immich : clé d'un lien /share/…, nom court d'un lien /s/…, ou lien collé (fabrication) */
export type ShareRef = { cle: string } | { slug: string } | { lien: string };

/** Cas de refus rendus par le relais ; « trop-d-essais » : limite de nginx, « reseau » : relais injoignable */
export type RefusalCode =
    | 'pas-un-lien' | 'lien-expire' | 'mot-de-passe' | 'mot-de-passe-faux' | 'trop-de-photos' | 'telechargement'
    | 'photo-introuvable' | 'format' | 'indisponible' | 'trop-d-essais' | 'reseau';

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

/** Photo du partage dont des visages sont nommés */
export interface NamedPhoto {
    id: string;
    metadata: PhotoMetadata;
    named: number;
}

const KNOWN_CODES: RefusalCode[] = [
    'pas-un-lien', 'lien-expire', 'mot-de-passe', 'mot-de-passe-faux', 'trop-de-photos', 'telechargement',
    'photo-introuvable', 'format', 'indisponible',
];

/** Lot de photos dont le relais lit les blocs XMP en une demande */
export const XMP_BATCH = 50;

export class Relay {
    constructor(private readonly address: string, private readonly share: ShareRef, private token?: string) {}

    withToken(token: string): Relay {
        return new Relay(this.address, this.share, token);
    }

    private async post(path: string, body: Record<string, unknown> = {}): Promise<Response> {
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
            throw new RelayError('trop-d-essais', 'Trop d’essais. Réessayez dans une minute.');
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
     * Photos du partage dont des visages sont nommés, dans l'ordre du partage. Le relais ne renvoie que les blocs XMP ;
     * ils sont lus ici, avec les règles de l'outil. `progress` : photos lues, sur le total.
     */
    async namedPhotos(ids: string[], progress?: (done: number, total: number) => void): Promise<NamedPhoto[]> {
        const named: NamedPhoto[] = [];
        for (let start = 0; start < ids.length; start += XMP_BATCH) {
            const body = await (await this.post('xmp', { photos: ids.slice(start, start + XMP_BATCH) })).json();
            for (const photo of body.photos as RelayedXmp[]) {
                const metadata = photo.lisible && photo.format ? readBlocks(photo.format, photo.blocs ?? []) : undefined;
                const count = metadata?.faces.filter(f => f.name.trim() !== '').length ?? 0;
                if (metadata && count > 0) {
                    named.push({ id: photo.id, metadata, named: count });
                }
            }
            progress?.(Math.min(start + XMP_BATCH, ids.length), ids.length);
        }
        return named;
    }

    async thumbnail(id: string): Promise<Blob> {
        return (await this.post('vignette', { photos: [id] })).blob();
    }

    async original(id: string): Promise<Uint8Array> {
        return new Uint8Array(await (await this.post('photo', { photos: [id] })).arrayBuffer());
    }
}

interface RelayedXmp {
    id: string;
    lisible: boolean;
    format?: 'jpeg' | 'png';
    blocs?: string[];
}

function readBlocks(format: 'jpeg' | 'png', blocks: string[]): PhotoMetadata | undefined {
    try {
        return readMetadataBlocks(format, blocks.map(fromBase64));
    } catch {
        return undefined; // données illisibles : la photo est simplement écartée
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
