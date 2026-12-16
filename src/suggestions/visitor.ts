// Suggestions d'un visiteur de lien de consultation : il propose un nom pour un visage, un autre nom pour un visage nommé,
// ou signale un visage oublié. Ses propositions restent d'abord sur son appareil (brouillon, un par lien), puis partent
// d'un seul geste ; la personne qui partage les relit, et Immich fait foi.
//
// Gardés par le navigateur (localStorage, propre au site) : son nom et son identifiant, une fois pour tous les liens ;
// le brouillon de chaque lien, rangé sous l'empreinte du partage (jamais sa clé). Le serveur ne garde, lui aussi, que
// l'empreinte de l'identifiant.

import { reactive } from 'vue';
import type { Area } from '../metadata';
import { sameFace, toRelayedFrame } from '../domain/immichFaces';
import { RelayError, type Relay, type SentSuggestion } from '../consultation/relay';

export const MAX_NAME = 200;
export const MAX_COMMENT = 2000;
const IDENTITY_KEY = 'photos-de-groupe.visiteur';
const DRAFT_PREFIX = 'photos-de-groupe.brouillon.';

/** Proposition du brouillon */
export interface DraftItem {
    key: string;
    photo: string;
    /** Visage d'Immich visé ; sans lui, visage signalé, désigné par son cadre */
    face?: string;
    /** Cadre d'un visage signalé (zone centrée, image redressée) */
    area?: Area;
    name: string;
    comment: string;
    /** Pour le récapitulatif : titre de la photo, numéro et nom du visage au moment de la proposition */
    photoTitle: string;
    number?: number;
    currentName?: string;
}

export const visitor = reactive({
    /** Suggestions possibles : page de consultation dont le partage est lu */
    enabled: false,
    author: '',
    id: '',
    draft: [] as DraftItem[],
    /** Ses propositions envoyées, encore en attente de relecture */
    sent: [] as SentSuggestion[],
});

let draftKey = '';

function readJson<T>(key: string): T | undefined {
    try {
        const text = window.localStorage.getItem(key);
        return text ? JSON.parse(text) as T : undefined;
    } catch {
        return undefined;
    }
}

function writeJson(key: string, value: unknown) {
    try {
        if (value === undefined) {
            window.localStorage.removeItem(key);
        } else {
            window.localStorage.setItem(key, JSON.stringify(value));
        }
    } catch {
        // stockage refusé (navigation privée stricte) : le brouillon vit le temps de la page
    }
}

async function fingerprint(text: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function newVisitorId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
}

/** Ouvre les suggestions d'un partage : nom et identifiant retenus, brouillon de ce lien, propositions en attente */
export async function startSuggestions(share: { cle: string } | { slug: string }, relay: Relay): Promise<void> {
    const identity = readJson<{ nom?: string; id?: string }>(IDENTITY_KEY) ?? {};
    visitor.author = typeof identity.nom === 'string' ? identity.nom : '';
    visitor.id = typeof identity.id === 'string' && /^[A-Za-z0-9_-]{32}$/.test(identity.id) ? identity.id : '';
    draftKey = DRAFT_PREFIX + await fingerprint('cle' in share ? `cle:${share.cle}` : `slug:${share.slug}`);
    const draft = readJson<DraftItem[]>(draftKey);
    visitor.draft = Array.isArray(draft) ? draft.filter(d => d && typeof d.photo === 'string' && typeof d.key === 'string') : [];
    visitor.enabled = true;
    await refreshSent(relay);
}

export async function refreshSent(relay: Relay): Promise<void> {
    if (!visitor.id) {
        visitor.sent = [];
        return;
    }
    try {
        visitor.sent = await relay.mySuggestions(visitor.id);
    } catch {
        // indisponible : ses propositions envoyées ne s'affichent pas, rien n'est perdu
    }
}

function saveDraft() {
    writeJson(draftKey, visitor.draft.length > 0 ? visitor.draft : undefined);
}

export function setAuthor(name: string) {
    visitor.author = name.trim();
    writeJson(IDENTITY_KEY, { nom: visitor.author, ...(visitor.id ? { id: visitor.id } : {}) });
}

export function addToDraft(item: Omit<DraftItem, 'key'>): DraftItem {
    const added = { ...item, key: newVisitorId().slice(0, 12) };
    visitor.draft.push(added);
    saveDraft();
    return added;
}

export function changeDraft(key: string, changes: Partial<Pick<DraftItem, 'name' | 'comment' | 'area'>>) {
    const item = visitor.draft.find(d => d.key === key);
    if (item) {
        Object.assign(item, changes);
        saveDraft();
    }
}

export function removeFromDraft(key: string) {
    visitor.draft = visitor.draft.filter(d => d.key !== key);
    saveDraft();
}

/** Visage de la photo : d'Immich (son identifiant), ou de l'outil seulement (sa place : il sera signalé à Immich) */
export type FaceRef = { immichId?: string; area: Area };

export function draftFor(photo: string, face: FaceRef): DraftItem | undefined {
    return visitor.draft.find(d => d.photo === photo
        && (face.immichId ? d.face === face.immichId : !d.face && !!d.area && sameFace(d.area, face.area)));
}

export function sentFor(photo: string, face: FaceRef): SentSuggestion[] {
    return visitor.sent.filter(s => s.photo === photo
        && (face.immichId ? s.visage === face.immichId : s.sorte === 'signaler' && sameFace(areaOf(s.cadre), face.area)));
}

/** Envoie tout le brouillon ; il n'est effacé qu'une fois l'envoi accepté */
export async function sendDraft(relay: Relay): Promise<number> {
    if (!visitor.id) {
        visitor.id = newVisitorId();
        setAuthor(visitor.author);
    }
    const sent = await relay.sendSuggestions(visitor.id, visitor.author, visitor.draft.map(item => ({
        photo: item.photo,
        ...(item.face ? { visage: item.face } : { cadre: toRelayedFrame(item.area!) }),
        nom: item.name,
        commentaire: item.comment,
    })));
    visitor.sent = [...visitor.sent, ...sent];
    visitor.draft = [];
    saveDraft();
    return sent.length;
}

export async function changeSent(relay: Relay, id: string, name: string, comment: string): Promise<void> {
    const changed = await relay.changeSuggestion(visitor.id, id, name, comment);
    visitor.sent = visitor.sent.map(s => (s.id === id ? changed : s));
}

export async function withdrawSent(relay: Relay, id: string): Promise<void> {
    try {
        await relay.withdrawSuggestion(visitor.id, id);
    } catch (error) {
        // déjà relue : elle n'est plus à lui
        if (!(error instanceof RelayError && error.code === 'suggestion-traitee')) {
            throw error;
        }
    }
    visitor.sent = visitor.sent.filter(s => s.id !== id);
}

/** Zone centrée d'un cadre rendu par le serveur */
export function areaOf(frame: { x: number; y: number; largeur: number; hauteur: number }): Area {
    return { x: frame.x + frame.largeur / 2, y: frame.y + frame.hauteur / 2, w: frame.largeur, h: frame.hauteur };
}
