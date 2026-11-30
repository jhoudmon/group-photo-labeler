// Ce que la photo affiche de ses visages ; le choix est retenu d'une photo à l'autre

import { ref, watch } from 'vue';

export type DisplayMode = 'none' | 'frames' | 'numbers' | 'names';

export const DISPLAY_MODES: { value: DisplayMode; label: string }[] = [
    { value: 'none', label: 'Aucun' },
    { value: 'frames', label: 'Cadres' },
    { value: 'numbers', label: 'Numéros' },
    { value: 'names', label: 'Noms' },
];

const KEY = 'photos-de-groupe.affichage';

function load(): DisplayMode {
    try {
        const saved = window.localStorage.getItem(KEY);
        return DISPLAY_MODES.some(m => m.value === saved) ? (saved as DisplayMode) : 'frames';
    } catch {
        return 'frames';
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
