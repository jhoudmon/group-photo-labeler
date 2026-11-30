// Lecture et écriture des données de la photo (JPEG ou PNG) ; l'image elle-même n'est jamais réencodée

import { parseExif } from './exif';
import { MAX_STANDARD_XMP, buildJpeg, isJpeg, jpegExif, jpegSize, jpegXmp, parseJpeg, withJpegXmp } from './jpeg';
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

function open(bytes: Uint8Array): Container {
    if (isJpeg(bytes)) {
        const file = parseJpeg(bytes);
        const { main, extended } = jpegXmp(file);
        const xmp: Document[] = [];
        if (main !== undefined) {
            const doc = parseXml(main);
            xmp.push(doc);
            const guid = text(property(descriptions(doc), NS.xmpNote, 'HasExtendedXMP'))?.trim();
            const extendedText = guid ? extended.get(guid) : undefined;
            if (extendedText !== undefined) {
                xmp.push(parseXml(extendedText));
            }
        }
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
