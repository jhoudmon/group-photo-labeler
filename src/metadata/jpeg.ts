// Segments d'un JPEG : lecture et remplacement du XMP (standard et étendu), sans jamais toucher aux données de l'image

import { ascii, concat, fromUtf8, md5Hex, readU16, readU32, startsWith, u16, u32, utf8 } from './bytes';

interface Segment {
    marker: number;
    /** Contenu du segment, sans le marqueur ni la longueur */
    data: Uint8Array;
}

export interface JpegFile {
    segments: Segment[];
    /** Tout ce qui suit les segments d'en-tête, à partir du premier SOS : recopié octet pour octet */
    tail: Uint8Array;
}

export const APP1 = 0xe1;
const SOS = 0xda;
const EOI = 0xd9;
const XMP_HEADER = ascii('http://ns.adobe.com/xap/1.0/\0');
const EXTENDED_HEADER = ascii('http://ns.adobe.com/xmp/extension/\0');
const EXIF_HEADER = ascii('Exif\0\0');

/** Place disponible pour le XMP dans un segment APP1 (64 Ko moins la longueur et l'en-tête) */
export const MAX_STANDARD_XMP = 0xffff - 2 - XMP_HEADER.length;
const MAX_EXTENDED_CHUNK = 0xffff - 2 - EXTENDED_HEADER.length - 32 - 8;

export function isJpeg(bytes: Uint8Array): boolean {
    return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export function parseJpeg(bytes: Uint8Array): JpegFile {
    if (!isJpeg(bytes)) {
        throw new Error('Ce fichier n’est pas un JPEG.');
    }
    const segments: Segment[] = [];
    let offset = 2;
    while (offset < bytes.length) {
        if (bytes[offset] !== 0xff) {
            throw new Error('JPEG mal formé.');
        }
        let markerOffset = offset + 1;
        while (bytes[markerOffset] === 0xff) {
            markerOffset++;
        }
        const marker = bytes[markerOffset];
        if (marker === SOS || marker === EOI) {
            return { segments, tail: bytes.subarray(offset) };
        }
        const length = readU16(bytes, markerOffset + 1);
        const end = markerOffset + 1 + length;
        if (length < 2 || end > bytes.length) {
            throw new Error('JPEG mal formé.');
        }
        segments.push({ marker, data: bytes.subarray(markerOffset + 3, end) });
        offset = end;
    }
    throw new Error('JPEG incomplet.');
}

export function buildJpeg(file: JpegFile): Uint8Array {
    const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
    for (const segment of file.segments) {
        parts.push(new Uint8Array([0xff, segment.marker]), u16(segment.data.length + 2), segment.data);
    }
    parts.push(file.tail);
    return concat(parts);
}

export function jpegSize(file: JpegFile): { width: number; height: number } {
    for (const segment of file.segments) {
        const m = segment.marker;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
            return { height: readU16(segment.data, 1), width: readU16(segment.data, 3) };
        }
    }
    throw new Error('Dimensions du JPEG introuvables.');
}

export function jpegExif(file: JpegFile): Uint8Array | undefined {
    const segment = file.segments.find(s => s.marker === APP1 && startsWith(s.data, EXIF_HEADER));
    return segment?.data.subarray(EXIF_HEADER.length);
}

export interface JpegXmp {
    main?: string;
    /** Parties du XMP étendu, réassemblées, par identifiant (GUID) */
    extended: Map<string, string>;
}

export function jpegXmp(file: JpegFile): JpegXmp {
    const result: JpegXmp = { extended: new Map() };
    const chunks = new Map<string, { length: number; parts: { offset: number; data: Uint8Array }[] }>();
    for (const segment of file.segments) {
        if (segment.marker !== APP1) {
            continue;
        }
        if (result.main === undefined && startsWith(segment.data, XMP_HEADER)) {
            result.main = fromUtf8(segment.data.subarray(XMP_HEADER.length));
        } else if (startsWith(segment.data, EXTENDED_HEADER)) {
            const at = EXTENDED_HEADER.length;
            const guid = String.fromCharCode(...segment.data.subarray(at, at + 32));
            const length = readU32(segment.data, at + 32);
            const offset = readU32(segment.data, at + 36);
            const entry = chunks.get(guid) ?? { length, parts: [] };
            entry.parts.push({ offset, data: segment.data.subarray(at + 40) });
            chunks.set(guid, entry);
        }
    }
    for (const [guid, entry] of chunks) {
        const whole = new Uint8Array(entry.length);
        let filled = 0;
        for (const part of entry.parts) {
            if (part.offset + part.data.length <= entry.length) {
                whole.set(part.data, part.offset);
                filled += part.data.length;
            }
        }
        if (filled === entry.length) {
            result.extended.set(guid, fromUtf8(whole));
        }
    }
    return result;
}

/** Identifiant d'un XMP étendu : empreinte MD5 de son texte */
export function extendedGuid(extended: string): string {
    return md5Hex(utf8(extended));
}

/** Remplace le XMP (et l'éventuel XMP étendu) ; les autres segments restent en place, dans le même ordre */
export function withJpegXmp(file: JpegFile, main: string, extended?: string): JpegFile {
    const mainBytes = utf8(main);
    if (mainBytes.length > MAX_STANDARD_XMP) {
        throw new Error('XMP trop volumineux pour un JPEG.');
    }
    const segments = file.segments.filter(
        s => !(s.marker === APP1 && (startsWith(s.data, XMP_HEADER) || startsWith(s.data, EXTENDED_HEADER))),
    );
    const added: Segment[] = [{ marker: APP1, data: concat([XMP_HEADER, mainBytes]) }];
    if (extended !== undefined) {
        const data = utf8(extended);
        const guid = ascii(extendedGuid(extended));
        for (let offset = 0; offset < data.length; offset += MAX_EXTENDED_CHUNK) {
            added.push({
                marker: APP1,
                data: concat([EXTENDED_HEADER, guid, u32(data.length), u32(offset), data.subarray(offset, offset + MAX_EXTENDED_CHUNK)]),
            });
        }
    }
    // Le XMP se place après les segments JFIF et EXIF de tête
    let position = 0;
    while (position < segments.length && isLeadingSegment(segments[position])) {
        position++;
    }
    segments.splice(position, 0, ...added);
    return { segments, tail: file.tail };
}

function isLeadingSegment(segment: Segment): boolean {
    return segment.marker === 0xe0 || (segment.marker === APP1 && startsWith(segment.data, EXIF_HEADER));
}
