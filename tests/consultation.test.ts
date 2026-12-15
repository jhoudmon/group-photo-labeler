import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMetadataBlocks, readPhoto, writePhoto, type Face, type PhotoMetadata } from '../src/metadata';
import { parseJpeg } from '../src/metadata/jpeg';
import { parsePng } from '../src/metadata/png';
import { CONSULTATION_TAG_ID, readConsultation } from '../src/consultation/declaration';
import { Relay, RelayError, XMP_BATCH, linkFragment, shareFromFragment } from '../src/consultation/relay';
import { facesCount, fileNameFor, photoDetails, photoTitle } from '../src/consultation/summary';
import { fuseFaces, immichFace } from '../src/domain/immichFaces';
import { ONLINE_TAG_ID, readOnline } from '../src/online';
import { fixture } from './helpers';

function faces(count: number, named = count): Face[] {
    return Array.from({ length: count }, (_, i) => ({
        area: { x: ((i % 20) + 0.5) / 20, y: (Math.floor(i / 20) + 0.5) / 12, w: 0.03, h: 0.05 },
        name: i < named ? `Prénom${i + 1} Nom${i + 1}` : '',
        number: i + 1,
        row: Math.floor(i / 20) + 1,
        link: `https://genealogie.exemple/base?p=${i + 1}`,
    }));
}

function metadata(overrides: Partial<PhotoMetadata> = {}): PhotoMetadata {
    return { title: '', date: '', location: { sublocation: '', city: '', country: '' }, faces: [], ...overrides };
}

/** Blocs XMP tels que le relais les renvoie (lus jusqu'au début de l'image) */
function jpegBlocks(bytes: Uint8Array): Uint8Array[] {
    const isXmp = (data: Uint8Array) => new TextDecoder('latin1').decode(data.subarray(0, 35)).startsWith('http://ns.adobe.com/x');
    return parseJpeg(bytes).segments.filter(s => s.marker === 0xe1 && isXmp(s.data)).map(s => s.data);
}

function base64(bytes: Uint8Array): string {
    return Buffer.from(bytes).toString('base64');
}

function page(tag: string): Document {
    return new DOMParser().parseFromString(`<!doctype html><html><head>${tag}</head><body></body></html>`, 'text/html');
}

describe('lecture des seuls blocs XMP', () => {
    it('lit un JPEG comme à l’ouverture, XMP étendu compris (200 personnes)', () => {
        const written = writePhoto(fixture('plain.jpg'), metadata({ title: 'Grand mariage', date: '1958-06-14', faces: faces(200) }));
        const blocks = jpegBlocks(written);
        expect(blocks.length).toBeGreaterThan(1);
        expect(readMetadataBlocks('jpeg', blocks)).toEqual(readPhoto(written).metadata);
    });

    it('lit un PNG', () => {
        const written = writePhoto(fixture('plain.png'), metadata({ title: 'Cousins', faces: faces(3) }));
        const blocks = parsePng(written).filter(c => c.type === 'iTXt').map(c => c.data);
        expect(readMetadataBlocks('png', blocks)).toEqual(readPhoto(written).metadata);
    });

    it('sans bloc : aucune donnée', () => {
        expect(readMetadataBlocks('jpeg', []).faces).toEqual([]);
    });
});

describe('relais de consultation', () => {
    afterEach(() => vi.unstubAllGlobals());

    function stubFetch(handler: (path: string, body: Record<string, unknown>) => Response) {
        const calls: { url: string; body: Record<string, unknown> }[] = [];
        vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
            const body = JSON.parse(String(init.body));
            calls.push({ url, body });
            return handler(url.replace('/consultation/', ''), body);
        }));
        return calls;
    }

    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

    it('envoie le partage et le jeton dans le corps, jamais dans l’adresse', async () => {
        const calls = stubFetch(() => json({ jeton: 'j' }));
        const relay = new Relay('/consultation', { cle: 'cle-secrete' });
        await relay.signIn('essai');
        await relay.withToken('jeton-1').details();
        expect(calls[0]).toEqual({ url: '/consultation/connexion', body: { partage: { cle: 'cle-secrete' }, motDePasse: 'essai' } });
        expect(calls[1]).toEqual({ url: '/consultation/partage', body: { partage: { cle: 'cle-secrete' }, jeton: 'jeton-1' } });
        expect(calls.every(c => !c.url.includes('cle-secrete'))).toBe(true);
    });

    it('rend les refus par leur code', async () => {
        stubFetch(() => json({ code: 'lien-expire', message: 'Ce lien n’est plus valable.' }, 410));
        await expect(new Relay('/consultation', { cle: 'c' }).details()).rejects.toMatchObject({ code: 'lien-expire' });
        stubFetch(() => new Response('<html>429</html>', { status: 429 }));
        await expect(new Relay('/consultation', { cle: 'c' }).signIn('x')).rejects.toMatchObject({ code: 'trop-d-essais' });
        stubFetch(() => json({ code: 'inconnu' }, 500));
        await expect(new Relay('/consultation', { cle: 'c' }).details()).rejects.toMatchObject({ code: 'indisponible' });
        vi.stubGlobal('fetch', vi.fn(async () => {
            throw new TypeError('réseau');
        }));
        await expect(new Relay('/consultation', { cle: 'c' }).details()).rejects.toBeInstanceOf(RelayError);
    });

    it('garde les photos qui ont des visages, de l’outil ou d’Immich, lues par lots', async () => {
        const named = writePhoto(fixture('plain.jpg'), metadata({ title: 'Noces', faces: faces(4, 2) }));
        const none = writePhoto(fixture('plain.jpg'), metadata({ title: 'Paysage' }));
        const immich = [{ id: 'v1', x: 0.1, y: 0.1, largeur: 0.05, hauteur: 0.05, nom: 'Marie' },
            { id: 'v2', x: 0.5, y: 0.1, largeur: 0.05, hauteur: 0.05, nom: '' }];
        const ids = Array.from({ length: XMP_BATCH + 2 }, (_, i) => `photo-${i}`);
        const calls = stubFetch((_, body) => json({
            photos: (body.photos as string[]).map(id => {
                if (id === 'photo-1' || id === `photo-${XMP_BATCH + 1}`) {
                    return { id, lisible: true, format: 'jpeg', orientation: 1, blocs: jpegBlocks(named).map(base64), visages: [] };
                }
                if (id === 'photo-2') { // format que l'outil n'ouvre pas : écartée malgré ses visages d'Immich
                    return { id, lisible: false, visages: immich };
                }
                if (id === 'photo-3') { // données de l'outil illisibles : les visages d'Immich suffisent
                    return { id, lisible: true, format: 'jpeg', blocs: ['bm9uIFhNUA=='], visages: immich };
                }
                if (id === 'photo-4') { // sans données de l'outil, visages d'Immich sans nom
                    return { id, lisible: true, format: 'jpeg', blocs: jpegBlocks(none).map(base64), visages: [immich[1]] };
                }
                return { id, lisible: true, format: 'jpeg', blocs: jpegBlocks(none).map(base64), visages: [] };
            }),
        }));
        const progress: number[] = [];
        const found = await new Relay('/consultation', { cle: 'c' }).photosWithFaces(ids, done => progress.push(done));
        expect(found.map(p => [p.id, p.faces, p.named, p.metadata.title])).toEqual([
            ['photo-1', 4, 2, 'Noces'], ['photo-3', 2, 1, ''], ['photo-4', 1, 0, 'Paysage'], [`photo-${XMP_BATCH + 1}`, 4, 2, 'Noces'],
        ]);
        expect(found[1].immich.map(f => f.id)).toEqual(['v1', 'v2']);
        expect(calls.map(c => (c.body.photos as string[]).length)).toEqual([XMP_BATCH, 2]);
        expect(progress).toEqual([XMP_BATCH, XMP_BATCH + 2]);
    });

    it('rapproche les visages de l’outil de ceux d’Immich dans l’image redressée', async () => {
        // Visage de l'outil enregistré dans le repère de l'image couchée (orientation 6) ; Immich le voit redressé
        const stored = { area: { x: 0.2, y: 0.7, w: 0.04, h: 0.06 }, name: 'Jeanne', number: 1, row: 1 };
        const photo = writePhoto(fixture('plain.jpg'), metadata({ faces: [stored] }));
        const shown = { x: 1 - 0.7, y: 0.2 }; // orientation 6 : (x, y) affiché = (1 - y, x) enregistré
        stubFetch(() => json({ photos: [{
            id: 'p', lisible: true, format: 'jpeg', orientation: 6, blocs: jpegBlocks(photo).map(base64),
            visages: [{ id: 'v', x: shown.x - 0.03, y: shown.y - 0.02, largeur: 0.06, hauteur: 0.04, nom: '' }],
        }] }));
        const [found] = await new Relay('/consultation', { cle: 'c' }).photosWithFaces(['p']);
        expect([found.faces, found.named]).toEqual([1, 1]);
    });
});

describe('lien de consultation', () => {
    it('met la clé, ou le nom court, après « # »', () => {
        expect(linkFragment({ cle: 'wuC3Fp-F_l' })).toBe('wuC3Fp-F_l');
        expect(linkFragment({ slug: 'mariage-1958' })).toBe('s/mariage-1958');
        expect(shareFromFragment('#wuC3Fp-F_l')).toEqual({ cle: 'wuC3Fp-F_l' });
        expect(shareFromFragment('#s/mariage-1958')).toEqual({ slug: 'mariage-1958' });
    });

    it('ne reconnaît rien d’autre', () => {
        for (const hash of ['', '#', '#a/b', '#cle avec espace', '#s/', '#s/%E0%A4%A', '#s/a%2Fb', `#${'a'.repeat(201)}`]) {
            expect(shareFromFragment(hash), hash).toBeUndefined();
        }
    });
});

describe('déclarations de la page', () => {
    it('consultation : adresse du relais, du site seulement', () => {
        const tag = (json: string) => `<script type="application/json" id="${CONSULTATION_TAG_ID}">${json}</script>`;
        expect(readConsultation(page(''))).toBeUndefined();
        expect(readConsultation(page(tag('{"relais": "/consultation"}')))).toEqual({ relay: '/consultation' });
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(readConsultation(page(tag('{"relais": "https://ailleurs.example/r"}')))).toBeUndefined();
        expect(readConsultation(page(tag('{"relais": "//ailleurs.example"}')))).toBeUndefined();
    });

    it('outil en ligne : relais facultatif, du site seulement', () => {
        const tag = (json: string) => `<script type="application/json" id="${ONLINE_TAG_ID}">${json}</script>`;
        expect(readOnline(page(tag('{"detection": "/d", "signOut": "/s", "consultation": "/consultation"}'))))
            .toEqual({ detection: '/d', signOut: '/s', consultation: '/consultation' });
        expect(readOnline(page(tag('{"detection": "/d", "signOut": "/s"}')))).toEqual({ detection: '/d', signOut: '/s' });
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        expect(readOnline(page(tag('{"detection": "/d", "signOut": "/s", "consultation": "https://ailleurs.example"}')))).toBeUndefined();
    });
});

describe('planche', () => {
    const photo = metadata({ title: 'Les mariés et leurs familles', date: '1958-06-14', location: { sublocation: 'Église', city: 'Laval', country: 'France' } });

    it('titre, date en toutes lettres et ville, visages nommés', () => {
        expect(photoTitle(photo)).toBe('Les mariés et leurs familles');
        expect(photoTitle(metadata())).toBe('Photo sans titre');
        expect(photoDetails(photo)).toBe('14 juin 1958 · Laval');
        expect(photoDetails(metadata())).toBe('');
        const count = (faces: number, named: number) => facesCount({ id: 'x', metadata: photo, immich: [], faces, named, title: '' });
        expect(count(1, 1)).toBe('1 visage nommé');
        expect(count(29, 29)).toBe('29 visages nommés');
        expect(count(62, 1)).toBe('62 visages, dont 1 nommé');
        expect(count(62, 2)).toBe('62 visages, dont 2 nommés');
        expect(count(3, 0)).toBe('3 visages, aucun nommé');
    });

    it('nom des exports tiré du titre', () => {
        expect(fileNameFor(photo.title)).toBe('les-maries-et-leurs-familles.jpg');
        expect(fileNameFor(metadata().title)).toBe('photo-de-groupe.jpg');
    });
});

describe('visages d’Immich', () => {
    const area = (x: number, y: number) => ({ x, y, w: 0.04, h: 0.06 });
    const tool = (x: number, y: number, name: string, link = '') => ({ area: area(x, y), name, number: 9, row: 1, link });
    const immich = (id: string, x: number, y: number, name: string) => ({ id, area: area(x, y), name });

    it('Immich fait foi ; l’outil complète un nom manquant, apporte son lien, ajoute un visage oublié', () => {
        const fused = fuseFaces(
            [tool(0.2, 0.3, 'Nom de l’outil', 'https://fiche/1'), tool(0.5, 0.3, 'Jeanne'), tool(0.8, 0.3, 'Oublié par Immich')],
            [immich('a', 0.201, 0.3, 'Nom d’Immich'), immich('b', 0.5, 0.301, ''), immich('c', 0.5, 0.7, '')],
        );
        expect(fused.map(f => [f.immichId, f.name, f.link])).toEqual([
            ['a', 'Nom d’Immich', 'https://fiche/1'],
            ['b', 'Jeanne', ''],
            ['c', '', undefined],
            [undefined, 'Oublié par Immich', ''],
        ]);
    });

    it('sans visages d’Immich, ceux de l’outil tels quels (numéros compris)', () => {
        const faces = [tool(0.2, 0.3, 'Jeanne')];
        expect(fuseFaces(faces, [])).toBe(faces);
    });

    it('un visage ne sert qu’une fois, aux centres les plus proches', () => {
        const fused = fuseFaces([tool(0.2, 0.3, 'Proche')], [immich('a', 0.21, 0.3, ''), immich('b', 0.2, 0.3, '')]);
        expect(fused.map(f => [f.immichId, f.name])).toEqual([['a', ''], ['b', 'Proche']]);
    });

    it('grand cadre (digiKam, outil) autour du cadre serré d’Immich : le même visage', () => {
        const large = { area: { x: 0.205, y: 0.31, w: 0.1, h: 0.14 }, name: 'digiKam', number: 1, row: 1, link: '' };
        const fused = fuseFaces([large], [immich('a', 0.2, 0.3, '')]);
        expect(fused.map(f => [f.immichId, f.name])).toEqual([['a', 'digiKam']]);
    });

    it('grand cadre qui touche le centre d’un voisin : deux visages distincts', () => {
        const large = { area: { x: 0.2, y: 0.3, w: 0.1, h: 0.14 }, name: 'Voisin', number: 1, row: 1, link: '' };
        const fused = fuseFaces([large], [immich('a', 0.24, 0.3, '')]);
        expect(fused).toHaveLength(2);
    });

    it('centres hors de l’autre cadre : deux visages distincts', () => {
        const fused = fuseFaces([tool(0.2, 0.3, 'Voisin')], [immich('a', 0.23, 0.3, '')]);
        expect(fused).toHaveLength(2);
    });

    it('cadre du relais (coin haut gauche) en zone centrée', () => {
        const face = immichFace({ id: 'v', x: 0.1, y: 0.2, largeur: 0.04, hauteur: 0.06, nom: 'Marie' });
        expect([face.id, face.name, face.area.w, face.area.h]).toEqual(['v', 'Marie', 0.04, 0.06]);
        expect(face.area.x).toBeCloseTo(0.12);
        expect(face.area.y).toBeCloseTo(0.23);
    });
});
