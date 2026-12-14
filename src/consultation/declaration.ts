// Consultation : la page /voir du site en ligne déclare l'outil en consultation par une balise, avec l'adresse du relais.
// L'outil y montre les photos d'un partage, sans aucun geste de modification. Sans cette balise, rien ne change.

import { sameSite } from '../online';

/** Identifiant de la balise : <script type="application/json" id="…">{"relais": "/consultation"}</script> */
export const CONSULTATION_TAG_ID = 'photos-de-groupe-consultation';

export interface ConsultationDeclaration {
    /** Adresse du relais de consultation */
    relay: string;
}

export function readConsultation(doc: Document): ConsultationDeclaration | undefined {
    const tag = doc.getElementById(CONSULTATION_TAG_ID);
    if (!tag || tag.getAttribute('type') !== 'application/json') {
        return undefined;
    }
    try {
        const declared = JSON.parse(tag.textContent ?? '');
        if (sameSite(declared?.relais)) {
            return { relay: declared.relais };
        }
    } catch {
        // balise illisible
    }
    console.warn('Déclaration de la consultation mal formée : ignorée.');
    return undefined;
}

export const consultation: ConsultationDeclaration | undefined = readConsultation(document);
