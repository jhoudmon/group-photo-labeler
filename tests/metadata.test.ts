import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { md5Hex } from '../src/metadata/bytes';
import { jpegXmp, parseJpeg } from '../src/metadata/jpeg';
import { parsePng } from '../src/metadata/png';
import { readPhoto, writePhoto, type Face, type PhotoMetadata } from '../src/metadata';
import { exiftool, exiftoolRewrite, exiftoolValidate, fixture } from './helpers';

function faces(count: number, withLinks: boolean): Face[] {
    return Array.from({ length: count }, (_, i) => ({
        area: { x: ((i % 20) + 0.5) / 20, y: (Math.floor(i / 20) + 0.5) / 12, w: 0.03, h: 0.05 },
        name: `Prénom${i + 1} Nom-de-famille${i + 1}`,
        number: i + 1,
        row: Math.floor(i / 20) + 1,
        link: withLinks ? `https://genealogie.exemple/base?p=prenom${i + 1}&n=nom-de-famille${i + 1}` : undefined,
    }));
}

function metadata(overrides: Partial<PhotoMetadata> = {}): PhotoMetadata {
    return { title: '', date: '', location: { sublocation: '', city: '', country: '' }, faces: [], ...overrides };
}

/** Segments et données de l'image d'un JPEG, hors XMP */
function jpegWithoutXmp(bytes: Uint8Array) {
    const file = parseJpeg(bytes);
    const isXmp = (data: Uint8Array) => new TextDecoder('latin1').decode(data.subarray(0, 35)).startsWith('http://ns.adobe.com/x');
    return {
        segments: file.segments.filter(s => !(s.marker === 0xe1 && isXmp(s.data))).map(s => [s.marker, Array.from(s.data)]),
        tail: Array.from(file.tail),
    };
}

describe('MD5', () => {
    it('donne la même empreinte que Node', () => {
        for (const text of ['', 'a', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'é'.repeat(1000)]) {
            const bytes = new TextEncoder().encode(text);
            expect(md5Hex(bytes)).toBe(createHash('md5').update(bytes).digest('hex').toUpperCase());
        }
    });
});

describe('lecture', () => {
    it('lit une photo sans XMP : dimensions, orientation et date de l’appareil', () => {
        const { metadata: m, info } = readPhoto(fixture('plain.jpg'));
        expect(info).toMatchObject({ format: 'jpeg', width: 64, height: 48, orientation: 1, cameraDate: '1987-06-12T14:30:00', facesSource: 'none' });
        expect(m).toEqual(metadata());
    });

    it('lit l’orientation d’une photo pivotée', () => {
        expect(readPhoto(fixture('rotated.jpg')).info.orientation).toBe(6);
    });

    it('lit les visages MWG, le titre, la date et le lieu, sans les régions qui ne sont pas des visages', () => {
        const { metadata: m, info } = readPhoto(fixture('mwg.jpg'));
        expect(info.facesSource).toBe('mwg');
        expect(m.title).toBe('Ancien titre');
        expect(m.date).toBe('1987-06');
        expect(m.location).toEqual({ sublocation: 'Mairie', city: 'Lyon', country: 'France' });
        expect(m.faces.map(f => ({ area: f.area, name: f.name }))).toEqual([
            { area: { x: 0.25, y: 0.4, w: 0.1, h: 0.15 }, name: 'Jean Martin' },
            { area: { x: 0.6, y: 0.5, w: 0.12, h: 0.16 }, name: '' },
        ]);
    });

    it('reprend les visages au format Microsoft, centrés', () => {
        const { metadata: m, info } = readPhoto(fixture('ms.jpg'));
        expect(info.facesSource).toBe('microsoft');
        expect(m.faces).toHaveLength(2);
        expect(m.faces[0].name).toBe('Marie Dupont');
        expect(m.faces[0].area.x).toBeCloseTo(0.175);
        expect(m.faces[0].area.y).toBeCloseTo(0.3);
    });

    it('lit un PNG', () => {
        const { metadata: m, info } = readPhoto(fixture('mwg.png'));
        expect(info).toMatchObject({ format: 'png', width: 64, height: 48 });
        expect(m.title).toBe('Titre PNG');
        expect(m.faces.map(f => f.name)).toEqual(['Claire Petit']);
    });

    it('refuse un format inconnu', () => {
        expect(() => readPhoto(new TextEncoder().encode('GIF89a...'))).toThrow(/JPEG et PNG/);
    });
});

describe('écriture', () => {
    it('écrit les données de l’outil, relues par exiftool et par l’outil', () => {
        const original = fixture('plain.jpg');
        const written = writePhoto(original, metadata({
            title: 'Mariage de Paul & Marie',
            date: '1987-06',
            location: { sublocation: 'Mairie du 2ᵉ', city: 'Lyon', country: 'France' },
            faces: [
                { area: { x: 0.2, y: 0.3, w: 0.1, h: 0.12 }, name: 'Marie Dupont', number: 2, row: 1, link: 'https://genealogie.exemple/?p=marie&n=dupont' },
                { area: { x: 0.5, y: 0.3, w: 0.1, h: 0.12 }, name: 'Jean Martin', number: 1, row: 1 },
                { area: { x: 0.7, y: 0.6, w: 0.1, h: 0.12 }, name: '', number: 3, row: 2 },
            ],
        }));

        expect(exiftoolValidate(written, 'jpg')).toEqual(exiftoolValidate(original, 'jpg'));
        const read = exiftool(written, 'jpg', '-XMP:all');
        expect(read).toMatchObject({
            Title: 'Mariage de Paul & Marie',
            DateCreated: '1987:06',
            Location: 'Mairie du 2ᵉ',
            City: 'Lyon',
            Country: 'France',
            PersonInImage: ['Jean Martin', 'Marie Dupont'],
            RegionInfo: { AppliedToDimensions: { W: 64, H: 48, Unit: 'pixel' } },
        });
        const regions = (read.RegionInfo as { RegionList: { Name?: string; Type: string; Area: Record<string, unknown> }[] }).RegionList;
        expect(regions.map(r => [r.Name, r.Type])).toEqual([['Marie Dupont', 'Face'], ['Jean Martin', 'Face'], [undefined, 'Face']]);
        expect(regions[0].Area).toMatchObject({ X: 0.2, Y: 0.3, W: 0.1, H: 0.12, Unit: 'normalized' });

        const again = readPhoto(written);
        expect(again.metadata.faces.map(({ name, number, row, link }) => ({ name, number, row, link }))).toEqual([
            { name: 'Marie Dupont', number: 2, row: 1, link: 'https://genealogie.exemple/?p=marie&n=dupont' },
            { name: 'Jean Martin', number: 1, row: 1, link: undefined },
            { name: '', number: 3, row: 2, link: undefined },
        ]);
        expect(again.info.cameraDate).toBe('1987-06-12T14:30:00');
    });

    it('ne touche ni à l’image ni aux autres segments du JPEG', () => {
        const original = fixture('mwg.jpg');
        const written = writePhoto(original, { ...readPhoto(original).metadata, title: 'Nouveau titre' });
        expect(jpegWithoutXmp(written)).toEqual(jpegWithoutXmp(original));
    });

    it('conserve tout ce que l’outil ne gère pas : mots-clés, régions qui ne sont pas des visages, champs d’autres logiciels', () => {
        const original = fixture('mwg.jpg');
        const { metadata: m } = readPhoto(original);
        m.faces[0].name = 'Jean Martin-Durand';
        m.faces[0].number = 1;
        m.faces[1].name = 'Paul Dupont';
        const written = writePhoto(original, m);

        expect(exiftoolValidate(written, 'jpg')).toEqual(exiftoolValidate(original, 'jpg'));
        const read = exiftool(written, 'jpg', '-XMP:all');
        expect(read.Subject).toEqual(['mariage', 'famille']);
        const regions = (read.RegionInfo as { RegionList: Record<string, unknown>[] }).RegionList;
        expect(regions).toHaveLength(3);
        expect(regions[0]).toMatchObject({ Name: 'Jean Martin-Durand', Type: 'Face', Description: 'Témoin' });
        expect(regions[1]).toMatchObject({ Name: 'Paul Dupont', Type: 'Face' });
        expect(regions[2]).toMatchObject({ Name: 'Rex', Type: 'Pet', Area: { X: 0.8, Y: 0.8, W: 0.2, H: 0.2 } });
    });

    it('laisse intacts les visages au format Microsoft et écrit les visages en MWG', () => {
        const original = fixture('ms.jpg');
        const written = writePhoto(original, readPhoto(original).metadata);
        const read = exiftool(written, 'jpg', '-XMP:all');
        expect(read.RegionInfoMP).toEqual(exiftool(original, 'jpg', '-XMP:all').RegionInfoMP);
        expect((read.RegionInfo as { RegionList: { Name: string }[] }).RegionList.map(r => r.Name)).toEqual(['Marie Dupont', 'Paul Dupont']);
        expect(readPhoto(written).info.facesSource).toBe('mwg');
    });

    it('retire un titre, une date ou un lieu effacés', () => {
        const original = fixture('mwg.jpg');
        const { metadata: m } = readPhoto(original);
        const written = writePhoto(original, { ...m, title: '', date: '', location: { sublocation: '', city: 'Lyon', country: '' } });
        const read = exiftool(written, 'jpg', '-XMP:all');
        expect(read.Title).toBeUndefined();
        expect(read.DateCreated).toBeUndefined();
        expect(read.Location).toBeUndefined();
        expect(read.City).toBe('Lyon');
    });

    it('donne le même fichier quand on réenregistre sans rien changer', () => {
        const original = fixture('mwg.jpg');
        const once = writePhoto(original, readPhoto(original).metadata);
        const twice = writePhoto(once, readPhoto(once).metadata);
        expect(twice).toEqual(once);
    });

    it('refuse une date mal écrite', () => {
        expect(() => writePhoto(fixture('plain.jpg'), metadata({ date: '06/1987' }))).toThrow(/Date du cliché invalide/);
    });

    it('accepte une année, un mois ou un jour', () => {
        for (const date of ['1987', '1987-06', '1987-06-12']) {
            expect(readPhoto(writePhoto(fixture('plain.jpg'), metadata({ date }))).metadata.date).toBe(date);
        }
    });

    it('écrit un PNG sans toucher à l’image', () => {
        const original = fixture('mwg.png');
        const { metadata: m } = readPhoto(original);
        m.faces.push({ area: { x: 0.2, y: 0.2, w: 0.1, h: 0.1 }, name: 'Lucien Petit', number: 2, row: 1 });
        const written = writePhoto(original, m);

        expect(exiftoolValidate(written, 'png')).toEqual(exiftoolValidate(original, 'png'));
        const read = exiftool(written, 'png', '-XMP:all');
        expect((read.RegionInfo as { RegionList: { Name: string }[] }).RegionList.map(r => r.Name)).toEqual(['Claire Petit', 'Lucien Petit']);
        const image = (bytes: Uint8Array) => parsePng(bytes).filter(c => c.type !== 'iTXt').map(c => [c.type, Array.from(c.data)]);
        expect(image(written)).toEqual(image(original));
    });
});

describe('liste de l’outil (numéro, rang, lien)', () => {
    const written = () => writePhoto(fixture('plain.jpg'), metadata({
        faces: [
            { area: { x: 0.2, y: 0.3, w: 0.1, h: 0.12 }, name: 'Marie Dupont', number: 1, row: 1, link: 'https://genealogie.exemple/marie' },
            { area: { x: 0.5, y: 0.3, w: 0.1, h: 0.12 }, name: 'Blanc gauche', number: 2, row: 1, link: 'https://genealogie.exemple/blanc' },
            { area: { x: 0.7, y: 0.6, w: 0.1, h: 0.12 }, name: '', number: 3, row: 2 },
        ],
    }));

    it('est rangée au niveau de la photo, pas dans les régions', () => {
        const read = exiftool(written(), 'jpg', '-XMP:all');
        expect(read.Faces).toEqual([
            { Number: 1, Row: 1, Link: 'https://genealogie.exemple/marie', X: 0.2, Y: 0.3, W: 0.1, H: 0.12 },
            { Number: 2, Row: 1, Link: 'https://genealogie.exemple/blanc', X: 0.5, Y: 0.3, W: 0.1, H: 0.12 },
            { Number: 3, Row: 2, X: 0.7, Y: 0.6, W: 0.1, H: 0.12 },
        ]);
        expect(JSON.stringify(read.RegionInfo)).not.toContain('Extensions');
    });

    it('reste rattachée aux visages quand un autre logiciel réécrit les régions (ordre, décimales, nom), comme digiKam', () => {
        const rewritten = exiftoolRewrite(written(), 'jpg',
            '-XMP-mwg-rs:RegionInfo={AppliedToDimensions={W=64,H=48,Unit=pixel},RegionList=['
            + '{Area={X=0.7,Y=0.6,W=0.1000001,H=0.1200001,Unit=normalized},Type=Face},'
            + '{Area={X=0.5000002,Y=0.3,W=0.0999999,H=0.12,Unit=normalized},Name=Blanc gauche renommé,Type=Face},'
            + '{Area={X=0.2,Y=0.3,W=0.1,H=0.12,Unit=normalized},Name=Marie Dupont,Type=Face}]}');
        const faces = readPhoto(rewritten).metadata.faces.map(({ name, number, row, link }) => ({ name, number, row, link }));
        expect(faces).toEqual([
            { name: '', number: 3, row: 2, link: undefined },
            { name: 'Blanc gauche renommé', number: 2, row: 1, link: 'https://genealogie.exemple/blanc' },
            { name: 'Marie Dupont', number: 1, row: 1, link: 'https://genealogie.exemple/marie' },
        ]);
    });

    it('ne rattache pas un visage déplacé ailleurs', () => {
        const rewritten = exiftoolRewrite(written(), 'jpg',
            '-XMP-mwg-rs:RegionInfo={AppliedToDimensions={W=64,H=48,Unit=pixel},RegionList=['
            + '{Area={X=0.2,Y=0.3,W=0.1,H=0.12,Unit=normalized},Name=Marie Dupont,Type=Face},'
            + '{Area={X=0.9,Y=0.9,W=0.1,H=0.12,Unit=normalized},Name=Blanc gauche,Type=Face}]}');
        const faces = readPhoto(rewritten).metadata.faces;
        expect(faces[0]).toMatchObject({ number: 1, link: 'https://genealogie.exemple/marie' });
        expect(faces[1].number).toBeUndefined();
        expect(faces[1].link).toBeUndefined();
    });
});

describe('taille du XMP dans un JPEG', () => {
    it('reste dans le XMP standard pour une photo de 30 personnes avec liens', () => {
        const written = writePhoto(fixture('plain.jpg'), metadata({ title: 'Trente', faces: faces(30, true) }));
        const photo = readPhoto(written);
        expect(photo.info.extendedXmp).toBe(false);
        expect(photo.metadata.faces).toHaveLength(30);
    });

    it('passe au XMP étendu pour 200 personnes avec liens, lu par exiftool et par l’outil', () => {
        const original = fixture('plain.jpg');
        const written = writePhoto(original, metadata({ title: 'Grand mariage', faces: faces(200, true) }));

        expect(exiftoolValidate(written, 'jpg')).toEqual(exiftoolValidate(original, 'jpg'));
        const read = exiftool(written, 'jpg', '-XMP:all');
        expect(read.Title).toBe('Grand mariage');
        expect((read.PersonInImage as string[])).toHaveLength(200);
        expect((read.RegionInfo as { RegionList: unknown[] }).RegionList).toHaveLength(200);

        const main = jpegXmp(parseJpeg(written)).main ?? '';
        expect(main).toContain('mwg-rs:Regions');
        expect(main).not.toContain('pdg:Faces');

        const photo = readPhoto(written);
        expect(photo.info.extendedXmp).toBe(true);
        expect(photo.metadata.faces).toHaveLength(200);
        expect(photo.metadata.faces[199]).toMatchObject({ number: 200, row: 10, link: 'https://genealogie.exemple/base?p=prenom200&n=nom-de-famille200' });
        expect(jpegWithoutXmp(written)).toEqual(jpegWithoutXmp(original));
    });

    it('revient au XMP standard quand les visages diminuent', () => {
        const big = writePhoto(fixture('plain.jpg'), metadata({ faces: faces(200, true) }));
        const small = writePhoto(big, { ...readPhoto(big).metadata, faces: faces(10, false) });
        const photo = readPhoto(small);
        expect(photo.info.extendedXmp).toBe(false);
        expect(photo.metadata.faces).toHaveLength(10);
        expect(exiftool(small, 'jpg', '-XMP:all').HasExtendedXMP).toBeUndefined();
    });
});
