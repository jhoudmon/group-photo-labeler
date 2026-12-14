// Ce que la planche et la fabrication du lien disent d'une photo et d'un partage

import { formatDateLong } from '../domain/date';
import type { PhotoMetadata } from '../metadata';
import type { NamedPhoto, ShareDetails } from './relay';

export function photoTitle(metadata: PhotoMetadata): string {
    return metadata.title.trim() || 'Photo sans titre';
}

/** Date en toutes lettres et lieu : « 14 juin 1958 · Laval » */
export function photoDetails(metadata: PhotoMetadata): string {
    const place = metadata.location.city || metadata.location.sublocation || metadata.location.country;
    return [metadata.date ? formatDateLong(metadata.date) : '', place].filter(Boolean).join(' · ');
}

export function namedFaces(photo: NamedPhoto): string {
    return `${photo.named} visage${photo.named > 1 ? 's' : ''} nommé${photo.named > 1 ? 's' : ''}`;
}

/** Titre de la planche : le nom de l'album, ou une désignation des photos partagées une à une */
export function shareTitle(details: ShareDetails): string {
    return details.titre || 'Photos partagées';
}

/** « 31 janvier 2027 » */
export function longDay(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
        ? iso
        : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

/** Nom de fichier tiré du titre de la photo, pour ses exports (le visiteur ne connaît pas le fichier d'origine) */
export function fileNameFor(metadata: PhotoMetadata): string {
    const stem = metadata.title
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60);
    return `${stem || 'photo-de-groupe'}.jpg`;
}
