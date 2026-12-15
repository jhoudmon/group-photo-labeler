// Ce que la planche et la fabrication du lien disent d'une photo et d'un partage

import { formatDateLong } from '../domain/date';
import type { PhotoMetadata } from '../metadata';
import type { FacesPhoto, ShareDetails } from './relay';

/** Titre d'une photo du partage : la description d'Immich, sinon le titre enregistré dans la photo */
export function photoTitle(photo: { title: string }): string {
    return photo.title.trim() || 'Photo sans titre';
}

/** Date en toutes lettres et lieu : « 14 juin 1958 · Laval » */
export function photoDetails(metadata: PhotoMetadata): string {
    const place = metadata.location.city || metadata.location.sublocation || metadata.location.country;
    return [metadata.date ? formatDateLong(metadata.date) : '', place].filter(Boolean).join(' · ');
}

/** « 62 visages, dont 1 nommé », « 29 visages nommés », « 3 visages, aucun nommé » */
export function facesCount(photo: FacesPhoto): string {
    const faces = `${photo.faces} visage${photo.faces > 1 ? 's' : ''}`;
    if (photo.named === photo.faces) {
        return `${faces} nommé${photo.faces > 1 ? 's' : ''}`;
    }
    if (photo.named === 0) {
        return `${faces}, aucun nommé`;
    }
    return `${faces}, dont ${photo.named} nommé${photo.named > 1 ? 's' : ''}`;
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
export function fileNameFor(title: string): string {
    const stem = title
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60);
    return `${stem || 'photo-de-groupe'}.jpg`;
}
