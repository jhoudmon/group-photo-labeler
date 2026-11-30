// Lecture de deux valeurs EXIF : l'orientation et la date de prise de vue (rien n'est jamais écrit en EXIF)

export interface ExifInfo {
    orientation?: number;
    /** Date de prise de vue, au format XMP (AAAA-MM-JJTHH:MM:SS) */
    dateTimeOriginal?: string;
}

const TAG_ORIENTATION = 0x0112;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATE_TIME_ORIGINAL = 0x9003;

/** Lit un bloc TIFF (contenu du segment EXIF, après « Exif\0\0 ») ; un bloc abîmé ne donne rien */
export function parseExif(tiff: Uint8Array): ExifInfo {
    try {
        return parse(tiff);
    } catch {
        return {};
    }
}

function parse(tiff: Uint8Array): ExifInfo {
    const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
    const order = String.fromCharCode(tiff[0], tiff[1]);
    if (order !== 'II' && order !== 'MM') {
        return {};
    }
    const little = order === 'II';
    const u16 = (offset: number) => view.getUint16(offset, little);
    const u32 = (offset: number) => view.getUint32(offset, little);
    if (u16(2) !== 42) {
        return {};
    }

    const info: ExifInfo = {};
    const readIfd = (offset: number, visit: (tag: number, type: number, count: number, valueOffset: number) => void) => {
        const count = u16(offset);
        for (let i = 0; i < count; i++) {
            const entry = offset + 2 + i * 12;
            visit(u16(entry), u16(entry + 2), u32(entry + 4), entry + 8);
        }
    };

    let exifIfd: number | undefined;
    readIfd(u32(4), (tag, type, _count, valueOffset) => {
        if (tag === TAG_ORIENTATION && type === 3) {
            info.orientation = u16(valueOffset);
        } else if (tag === TAG_EXIF_IFD) {
            exifIfd = u32(valueOffset);
        }
    });
    if (exifIfd !== undefined) {
        readIfd(exifIfd, (tag, type, count, valueOffset) => {
            if (tag === TAG_DATE_TIME_ORIGINAL && type === 2 && count >= 19) {
                const start = count > 4 ? u32(valueOffset) : valueOffset;
                const text = String.fromCharCode(...tiff.subarray(start, start + 19));
                const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(text);
                if (match && match[1] !== '0000') {
                    info.dateTimeOriginal = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}`;
                }
            }
        });
    }
    return info;
}
