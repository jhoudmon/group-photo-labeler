// Lecture et écriture des données de la photo (JPEG ou PNG) ; l'image elle-même n'est jamais réencodée

import { parseExif } from './exif';
import { APP1, MAX_STANDARD_XMP, buildJpeg, isJpeg, jpegExif, jpegSize, jpegXmp, parseJpeg, withJpegXmp, type JpegFile } from './jpeg';
import { isValidDate, type Photo, type PhotoMetadata } from './model';
import { buildPng, isPng, parsePng, pngSize, pngXmp, withPngXmp } from './png';
import { NS, descriptions, parseXml, property, text } from './rdf';
import { readXmp } from './xmp-read';
import { buildXmp } from './xmp-write';

export type { Area, Face, Location, Photo, PhotoInfo, PhotoMetadata } from './model';
export { isValidDate } from './model';

interface Container {
    format: 'jpeg' | 'png';
    width: number;
    height: number;
    /** XMP principal puis, s'il existe, le XMP étendu qu'il désigne */
    xmp: Document[];
    orientation?: number;
    cameraDate?: string;
}

/** XMP principal puis, s'il existe, le XMP étendu qu'il désigne */
function jpegDocuments(file: JpegFile): Document[] {
    const { main, extended } = jpegXmp(file);
    if (main === undefined) {
        return [];
    }
    const doc = parseXml(main);
    const guid = text(property(descriptions(doc), NS.xmpNote, 'HasExtendedXMP'))?.trim();
    const extendedText = guid ? extended.get(guid) : undefined;
    return extendedText !== undefined ? [doc, parseXml(extendedText)] : [doc];
}

function open(bytes: Uint8Array): Container {
    if (isJpeg(bytes)) {
        const file = parseJpeg(bytes);
        const xmp = jpegDocuments(file);
        const exifBlock = jpegExif(file);
        const exif = exifBlock ? parseExif(exifBlock) : {};
        return { format: 'jpeg', ...jpegSize(file), xmp, orientation: exif.orientation, cameraDate: exif.dateTimeOriginal };
    }
    if (isPng(bytes)) {
        const chunks = parsePng(bytes);
        const main = pngXmp(chunks);
        return { format: 'png', ...pngSize(chunks), xmp: main !== undefined ? [parseXml(main)] : [] };
    }
    throw new Error('Format non pris en charge : seules les photos JPEG et PNG peuvent être ouvertes.');
}

/**
 * Données de l'outil lues dans les seuls blocs XMP d'une photo, sans le reste du fichier (consultation : le serveur
 * ne renvoie que ces blocs) — JPEG : contenu des segments APP1 XMP et XMP étendu ; PNG : contenu du bloc iTXt XMP.
 * Mêmes règles de lecture qu'à l'ouverture de la photo ; zones dans le repère de l'image enregistrée.
 */
export function readMetadataBlocks(format: 'jpeg' | 'png', blocks: Uint8Array[]): PhotoMetadata {
    return readBlocks(format, blocks).metadata;
}

/** Mêmes données, et l'orientation écrite dans le XMP (celle des PNG ; celle des JPEG est dans l'EXIF) */
export function readBlocks(format: 'jpeg' | 'png', blocks: Uint8Array[]): { metadata: PhotoMetadata; orientation?: number } {
    if (format === 'jpeg') {
        return readXmp(jpegDocuments({ segments: blocks.map(data => ({ marker: APP1, data })), tail: new Uint8Array() }));
    }
    const main = pngXmp(blocks.map(data => ({ type: 'iTXt', data })));
    return readXmp(main !== undefined ? [parseXml(main)] : []);
}

export function readPhoto(bytes: Uint8Array): Photo {
    const container = open(bytes);
    const content = readXmp(container.xmp);
    return {
        metadata: content.metadata,
        info: {
            format: container.format,
            width: container.width,
            height: container.height,
            orientation: container.orientation ?? content.orientation ?? 1,
            cameraDate: container.cameraDate ?? content.cameraDate,
            facesSource: content.facesSource,
            extendedXmp: container.xmp.length > 1,
        },
    };
}

/** Nouvelle version du fichier avec les données de l'outil ; tout le reste du fichier est recopié tel quel */
export function writePhoto(bytes: Uint8Array, metadata: PhotoMetadata): Uint8Array {
    const date = metadata.date.trim();
    if (date !== '' && !isValidDate(date)) {
        throw new Error(`Date du cliché invalide : « ${date} ».`);
    }
    const container = open(bytes);
    const size = { width: container.width, height: container.height };
    if (container.format === 'jpeg') {
        const xmp = buildXmp(container.xmp, metadata, size, MAX_STANDARD_XMP);
        return buildJpeg(withJpegXmp(parseJpeg(bytes), xmp.main, xmp.extended));
    }
    const xmp = buildXmp(container.xmp, metadata, size);
    return buildPng(withPngXmp(parsePng(bytes), xmp.main));
}
