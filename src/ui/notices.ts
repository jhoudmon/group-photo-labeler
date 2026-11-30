// Messages brefs en bas de l'écran (« 4 visages ajoutés », erreurs)

import { reactive } from 'vue';

export interface Notice {
    id: number;
    text: string;
    kind: 'info' | 'error';
}

export const notices = reactive<Notice[]>([]);
let nextId = 1;

export function notify(text: string, kind: Notice['kind'] = 'info'): void {
    const notice = { id: nextId++, text, kind };
    notices.push(notice);
    setTimeout(() => dismiss(notice.id), kind === 'error' ? 8000 : 3500);
}

export function dismiss(id: number): void {
    const index = notices.findIndex(n => n.id === id);
    if (index >= 0) {
        notices.splice(index, 1);
    }
}
