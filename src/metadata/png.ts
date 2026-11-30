// Blocs d'un PNG : lecture et remplacement du XMP (bloc iTXt « XML:com.adobe.xmp »), sans toucher à l'image

import { ascii, concat, crc32, fromUtf8, readU32, startsWith, toAscii, u32, utf8 } from './bytes';

interface Chunk {
    type: string;
    data: Uint8Array;
}

const SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const XMP_KEYWORD = ascii('XML:com.adobe.xmp\0');

export function isPng(bytes: Uint8Array): boolean {
    return startsWith(bytes, SIGNATURE);
}

export function parsePng(bytes: Uint8Array): Chunk[] {
    if (!isPng(bytes)) {
        throw new Error('Ce fichier n’est pas un PNG.');
    }
    const chunks: Chunk[] = [];
    let offset = SIGNATURE.length;
    while (offset + 12 <= bytes.length) {
        const length = readU32(bytes, offset);
        const end = offset + 12 + length;
        if (end > bytes.length) {
            throw new Error('PNG mal formé.');
        }
        const type = toAscii(bytes.subarray(offset + 4, offset + 8));
        chunks.push({ type, data: bytes.subarray(offset + 8, offset + 8 + length) });
        offset = end;
        if (type === 'IEND') {
            return chunks;
        }
    }
    throw new Error('PNG incomplet.');
}

export function buildPng(chunks: Chunk[]): Uint8Array {
    const parts: Uint8Array[] = [SIGNATURE];
    for (const chunk of chunks) {
        const typeAndData = concat([ascii(chunk.type), chunk.data]);
        parts.push(u32(chunk.data.length), typeAndData, u32(crc32(typeAndData)));
    }
    return concat(parts);
}

export function pngSize(chunks: Chunk[]): { width: number; height: number } {
    const header = chunks[0];
    if (header?.type !== 'IHDR') {
        throw new Error('PNG mal formé.');
    }
    return { width: readU32(header.data, 0), height: readU32(header.data, 4) };
}

function isXmpChunk(chunk: Chunk): boolean {
    return chunk.type === 'iTXt' && startsWith(chunk.data, XMP_KEYWORD);
}

export function pngXmp(chunks: Chunk[]): string | undefined {
    const chunk = chunks.find(isXmpChunk);
    if (!chunk) {
        return undefined;
    }
    let at = XMP_KEYWORD.length;
    if (chunk.data[at] !== 0) {
        throw new Error('XMP compressé dans le PNG : non pris en charge.');
    }
    at += 2;
    at = chunk.data.indexOf(0, at) + 1; // langue
    at = chunk.data.indexOf(0, at) + 1; // mot-clé traduit
    return fromUtf8(chunk.data.subarray(at));
}

/** Remplace le XMP ; il est placé avant les données de l'image, comme le recommande la norme */
export function withPngXmp(chunks: Chunk[], xmp: string): Chunk[] {
    const result = chunks.filter(c => !isXmpChunk(c));
    const chunk: Chunk = { type: 'iTXt', data: concat([XMP_KEYWORD, new Uint8Array([0, 0, 0, 0]), utf8(xmp)]) };
    const position = result.findIndex(c => c.type === 'IDAT');
    result.splice(position < 0 ? 1 : position, 0, chunk);
    return result;
}
