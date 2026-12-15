// Version en ligne : le site qui publie l'outil (faceDetector, derrière sa connexion) le déclare par une balise ajoutée
// à la page. Sans elle, l'outil est la version locale : il n'appelle aucun service et ne connaît aucune adresse.

/**
 * Identifiant de la balise de déclaration :
 * <script type="application/json" id="…">{"detection": "…", "signOut": "…", "consultation": "…", "edition": "…",
 * "immich": "https://…"}</script>
 */
export const ONLINE_TAG_ID = 'photos-de-groupe-en-ligne';

export interface Online {
    /** Adresse de la détection des visages par le serveur */
    detection: string;
    /** Adresse de déconnexion */
    signOut: string;
    /** Adresse du relais de consultation, si le site le propose : fabrication des liens de consultation */
    consultation?: string;
    /** Adresse de l'édition des photos d'Immich (compléter les visages), pour la personne qui partage seulement */
    edition?: string;
    /** Adresse publique d'Immich, avec l'édition : liens « Nommer ou corriger dans Immich » */
    immich?: string;
}

/** Une adresse du site lui-même (« /… »), jamais d'un autre site */
export function sameSite(value: unknown): value is string {
    return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');
}

/** Adresse https d'un site (Immich), sans chemin ni paramètre */
function publicAddress(value: unknown): value is string {
    if (typeof value !== 'string') {
        return false;
    }
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.origin === value && !url.username;
    } catch {
        return false;
    }
}

/** Déclaration lue dans la page ; undefined pour la version locale, ou si la balise est mal formée */
export function readOnline(doc: Document): Online | undefined {
    const tag = doc.getElementById(ONLINE_TAG_ID);
    if (!tag || tag.getAttribute('type') !== 'application/json') {
        return undefined;
    }
    try {
        const declared = JSON.parse(tag.textContent ?? '');
        const { consultation, edition, immich } = declared ?? {};
        const optional = (value: unknown) => value === undefined || sameSite(value);
        if (sameSite(declared?.detection) && sameSite(declared?.signOut) && optional(consultation) && optional(edition)
            && (immich === undefined || publicAddress(immich))) {
            return {
                detection: declared.detection, signOut: declared.signOut,
                ...(consultation ? { consultation } : {}),
                ...(edition && immich ? { edition, immich } : {}),
            };
        }
    } catch {
        // balise illisible : version locale
    }
    console.warn('Déclaration de la version en ligne mal formée : outil en version locale.');
    return undefined;
}

export const online: Online | undefined = readOnline(document);

/** Texte affiché près de la détection, en ligne */
export const DETECTION_NOTICE = 'La photo est envoyée au serveur pour la détection, puis effacée.';
