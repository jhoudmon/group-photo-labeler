// Consultation : état des écrans de suggestion du visiteur (photo ouverte, fenêtre de proposition, signalement en cours,
// récapitulatif), partagé par la page, la photo et la fiche du visage touché

import { reactive, shallowRef } from 'vue';
import type { Relay, SentSuggestion } from '../consultation/relay';
import { addSignalledFace, session, type EditFace } from '../state/session';
import { sameFace } from '../domain/immichFaces';
import type { Area } from '../metadata';
import { areaOf, visitor, type DraftItem } from './visitor';

/** Fenêtre de proposition : sur un visage d'Immich, sur un visage signalé, ou pour changer une proposition envoyée */
export type ProposalRequest =
    | { kind: 'face'; face?: string; area: Area; number: number; currentName: string; draft?: DraftItem }
    | { kind: 'signal'; sessionFace: number; draft?: DraftItem }
    | { kind: 'sent'; sent: SentSuggestion; label: string };

export const visitorUi = reactive({
    /** Photo ouverte : identifiant dans Immich et titre */
    photo: '',
    photoTitle: '',
    /** « Signaler un visage » : le prochain toucher sur la photo pose un cadre */
    signalling: false,
    dialog: undefined as ProposalRequest | undefined,
    recap: false,
});

export const visitorRelay = shallowRef<Relay>();

/**
 * Visages signalés de la photo ouverte (brouillon et envoyés), montrés sur elle ; sauf ceux posés sur un visage déjà
 * montré (visage de l'outil qu'Immich n'a pas : la proposition s'affiche sur lui)
 */
export function showSignalled(photo: string): void {
    const shown = session.faces.map(f => f.area);
    const free = (area: Area) => !shown.some(a => sameFace(a, area));
    for (const item of visitor.draft.filter(d => d.photo === photo && !d.face && d.area && free(d.area))) {
        addSignalledFace({ x: item.area!.x, y: item.area!.y }, item.area, { kind: 'draft', key: item.key });
    }
    for (const sent of visitor.sent.filter(s => s.photo === photo && s.sorte === 'signaler' && free(areaOf(s.cadre)))) {
        addSignalledFace({ x: 0, y: 0 }, areaOf(sent.cadre), { kind: 'sent', key: sent.id });
    }
}

/** Retire de la photo un visage signalé (abandonné, ou retiré des propositions) */
export function dropSignalled(id: number): void {
    session.faces = session.faces.filter(f => f.id !== id);
}

export function signalledDraft(face: EditFace): DraftItem | undefined {
    return face.suggestion?.kind === 'draft' ? visitor.draft.find(d => d.key === face.suggestion!.key) : undefined;
}

export function signalledSent(face: EditFace): SentSuggestion | undefined {
    return face.suggestion?.kind === 'sent' ? visitor.sent.find(s => s.id === face.suggestion!.key) : undefined;
}
