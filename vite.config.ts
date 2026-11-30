import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
    // Un seul fichier HTML, tout compris (code, styles, modèle de détection) : il s'ouvre sans serveur ni installation
    plugins: [vue(), viteSingleFile(), namedFile('photos-de-groupe.html')],
    server: { host: true, port: 5174, strictPort: true },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.ts'],
    },
});

/** Le fichier livré porte le nom de l'outil, reconnaissable une fois téléchargé ou envoyé (et non « index.html ») */
function namedFile(name: string): Plugin {
    return {
        name: 'photos-de-groupe:nom-du-fichier',
        enforce: 'post',
        generateBundle(_, bundle) {
            const page = bundle['index.html'];
            if (page?.type === 'asset') {
                delete bundle['index.html'];
                this.emitFile({ type: 'asset', fileName: name, source: page.source });
            }
        },
    };
}
