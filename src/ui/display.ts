// Ce que la photo affiche de ses visages ; le choix est retenu d'une photo à l'autre

import { ref, watch } from 'vue';
import { compact } from './layout';

export type DisplayMode = 'none' | 'frames' | 'numbers' | 'names';

export const DISPLAY_MODES: { value: DisplayMode; label: string }[] = [
    { value: 'none', label: 'Aucun' },
    { value: 'frames', label: 'Cadres' },
    { value: 'numbers', label: 'Numéros' },
    { value: 'names', label: 'Noms' },
];

const KEY = 'photos-de-groupe.affichage';

/** Par défaut : les cadres sur ordinateur ; rien sur téléphone, où cent cadres cacheraient les visages */
function load(): DisplayMode {
    const fallback: DisplayMode = compact.value ? 'none' : 'frames';
    try {
        const saved = window.localStorage.getItem(KEY);
        return DISPLAY_MODES.some(m => m.value === saved) ? (saved as DisplayMode) : fallback;
    } catch {
        return fallback;
    }
}

export const displayMode = ref<DisplayMode>(load());

watch(displayMode, mode => {
    try {
        window.localStorage.setItem(KEY, mode);
    } catch {
        // stockage indisponible : le choix dure le temps de la page
    }
});
