// Détection des visages par le serveur (version en ligne) : la photo d'origine est envoyée telle quelle, avec
// l'orientation lue par l'outil ; le serveur redresse l'image comme l'outil l'affiche et rend les cadres dans ce repère.

import type { Detection } from '../domain/faceFit';

export interface ServerPhoto {
    bytes: Uint8Array;
    format: 'jpeg' | 'png';
    orientation: number;
    /** Dimensions de l'image affichée : celles que le serveur doit avoir lues */
    width: number;
    height: number;
}

interface ServerFace {
    x: number;
    y: number;
    w: number;
    h: number;
    score: number;
}

/** Visages de la photo, en pixels de l'image affichée, cadres par leur centre. `signal` arrête l'envoi (AbortError). */
export async function detectOnServer(address: string, photo: ServerPhoto, signal?: AbortSignal): Promise<Detection[]> {
    const type = photo.format === 'png' ? 'image/png' : 'image/jpeg';
    let response: Response;
    try {
        response = await fetch(`${address}?orientation=${photo.orientation}`, {
            method: 'POST',
            headers: { 'Content-Type': type },
            body: new Blob([photo.bytes as BlobPart], { type }),
            credentials: 'same-origin',
            // Session expirée : la connexion renvoie vers la page de connexion, qu'on ne suit pas
            redirect: 'manual',
            signal,
        });
    } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
            throw error;
        }
        throw new Error('le serveur ne répond pas. Vérifiez la connexion à Internet, puis réessayez.');
    }
    if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
        throw new Error('la session a expiré. Rechargez la page pour vous reconnecter (enregistrez d’abord la photo).');
    }
    const body = await response.json().catch(() => undefined);
    if (!response.ok) {
        // Message du serveur, rédigé pour être affiché (« Cette photo dépasse 50 Mo. »), après « Détection impossible : »
        const message: string = typeof body?.message === 'string' ? body.message : `le serveur a répondu ${response.status}.`;
        throw new Error(message.charAt(0).toLowerCase() + message.slice(1));
    }
    if (body?.width !== photo.width || body?.height !== photo.height || !Array.isArray(body?.faces)) {
        throw new Error('le serveur n’a pas lu la photo comme elle est affichée.');
    }
    return (body.faces as ServerFace[]).map(f => ({ x: f.x + f.w / 2, y: f.y + f.h / 2, w: f.w, h: f.h, score: f.score }));
}
