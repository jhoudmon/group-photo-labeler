// Données de la photo gérées par l'outil

/** Zone d'un visage, normalisée (0 à 1) ; x et y désignent le centre, comme dans les régions MWG */
export interface Area {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Face {
    area: Area;
    /** Nom ; vide pour un visage sans nom */
    name: string;
    /** Numéro gardé dans la photo (liste de l'outil) ; absent si le visage n'y est pas rattaché */
    number?: number;
    /** Rang (1 = rang du haut) */
    row?: number;
    link?: string;
    /** Région d'origine (XML), pour conserver les champs écrits par d'autres logiciels ; ne pas modifier */
    source?: string;
}

export interface Location {
    /** Lieu précis (IPTC « Sublocation ») */
    sublocation: string;
    city: string;
    country: string;
}

export interface PhotoMetadata {
    title: string;
    /** Date du cliché au format XMP : AAAA, AAAA-MM ou AAAA-MM-JJ (éventuellement suivie de l'heure) ; vide si non saisie */
    date: string;
    location: Location;
    faces: Face[];
}

export interface PhotoInfo {
    format: 'jpeg' | 'png';
    /** Dimensions de l'image enregistrée (avant orientation) */
    width: number;
    height: number;
    /** Orientation EXIF (1 à 8) */
    orientation: number;
    /** Date de prise de vue inscrite par l'appareil, au format XMP */
    cameraDate?: string;
    /** Origine des visages lus : régions MWG, régions Microsoft, ou aucune */
    facesSource: 'mwg' | 'microsoft' | 'none';
    /** XMP étendu présent */
    extendedXmp: boolean;
}

export interface Photo {
    metadata: PhotoMetadata;
    info: PhotoInfo;
}

const DATE_PATTERN = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01])(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}:\d{2}|Z)?)?)?)?$/;

/** Une date du cliché acceptée par le XMP : année, mois ou jour (l'heure éventuelle est conservée) */
export function isValidDate(date: string): boolean {
    return DATE_PATTERN.test(date);
}
