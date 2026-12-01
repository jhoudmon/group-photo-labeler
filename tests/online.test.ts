import { afterEach, describe, expect, it, vi } from 'vitest';
import { ONLINE_TAG_ID, readOnline } from '../src/online';
import { detectOnServer, type ServerPhoto } from '../src/detection/server';

function page(tag: string): Document {
    return new DOMParser().parseFromString(`<!doctype html><html><head>${tag}</head><body></body></html>`, 'text/html');
}

const declaration = (json: string, type = 'application/json') => `<script type="${type}" id="${ONLINE_TAG_ID}">${json}</script>`;

describe('version en ligne déclarée par la page', () => {
    it('sans balise, version locale', () => {
        expect(readOnline(page(''))).toBeUndefined();
    });

    it('lit les adresses de détection et de déconnexion', () => {
        expect(readOnline(page(declaration('{"detection": "/detection", "signOut": "/oauth2/sign_out"}'))))
            .toEqual({ detection: '/detection', signOut: '/oauth2/sign_out' });
    });

    it('n’accepte que des adresses du site lui-même, et une balise bien formée', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        for (const json of [
            '{"detection": "https://ailleurs.example/detection", "signOut": "/oauth2/sign_out"}',
            '{"detection": "//ailleurs.example/detection", "signOut": "/oauth2/sign_out"}',
            '{"detection": "/\\\\ailleurs.example", "signOut": "/oauth2/sign_out"}',
            '{"detection": "/detection", "signOut": "javascript:alert(1)"}',
            '{"detection": "/detection"}',
            'pas du JSON',
        ]) {
            expect(readOnline(page(declaration(json))), json).toBeUndefined();
        }
        expect(readOnline(page(declaration('{"detection": "/detection", "signOut": "/s"}', 'text/javascript')))).toBeUndefined();
    });
});

describe('détection par le serveur', () => {
    const photo: ServerPhoto = { bytes: new Uint8Array([0xff, 0xd8, 0xff]), format: 'jpeg', orientation: 6, width: 300, height: 400 };

    afterEach(() => vi.unstubAllGlobals());

    function answer(status: number, body: unknown, init: Partial<Response> = {}) {
        const fetch = vi.fn().mockResolvedValue({ ok: status < 300, status, type: 'basic', json: async () => body, ...init });
        vi.stubGlobal('fetch', fetch);
        return fetch;
    }

    it('envoie le fichier d’origine avec l’orientation de l’outil, et rend les cadres par leur centre', async () => {
        const fetch = answer(200, { width: 300, height: 400, faces: [{ x: 10, y: 20, w: 30, h: 40, score: 0.9 }] });
        expect(await detectOnServer('/detection', photo)).toEqual([{ x: 25, y: 40, w: 30, h: 40, score: 0.9 }]);
        const [url, init] = fetch.mock.calls[0];
        expect(url).toBe('/detection?orientation=6');
        expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, redirect: 'manual' });
        expect(new Uint8Array(await (init.body as Blob).arrayBuffer())).toEqual(photo.bytes);
    });

    it('refuse une réponse dont les dimensions ne sont pas celles de l’image affichée', async () => {
        answer(200, { width: 400, height: 300, faces: [] });
        await expect(detectOnServer('/detection', photo)).rejects.toThrow('pas lu la photo comme elle est affichée');
    });

    it('reprend le message du serveur', async () => {
        answer(413, { message: 'Cette photo dépasse 50 Mo.' });
        await expect(detectOnServer('/detection', photo)).rejects.toThrow('cette photo dépasse 50 Mo.');
    });

    it('signale une session expirée (renvoi vers la connexion)', async () => {
        answer(0, undefined, { type: 'opaqueredirect' });
        await expect(detectOnServer('/detection', photo)).rejects.toThrow('session a expiré');
    });

    it('signale un serveur injoignable, mais laisse passer l’arrêt demandé', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        await expect(detectOnServer('/detection', photo)).rejects.toThrow('ne répond pas');
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('arrêt', 'AbortError')));
        await expect(detectOnServer('/detection', photo)).rejects.toMatchObject({ name: 'AbortError' });
    });
});
