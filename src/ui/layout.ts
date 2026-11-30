// Mise en page téléphone : écran étroit, ou téléphone tenu à l'horizontale (peu de hauteur)

import { ref } from 'vue';

const QUERY = '(max-width: 700px), (max-height: 500px)';

function matcher(): MediaQueryList | undefined {
    return typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : undefined;
}

const media = matcher();

/** Vrai sur téléphone : consultation et corrections ponctuelles, le travail en série se fait sur ordinateur */
export const compact = ref(media?.matches ?? false);

media?.addEventListener('change', event => (compact.value = event.matches));
