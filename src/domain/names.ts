// Noms et liens déjà saisis, retenus dans le navigateur pour les proposer d'une photo à l'autre

export interface KnownName {
    name: string;
    link?: string;
}

const KEY = 'photos-de-groupe.noms';
const MAX_NAMES = 2000;

export function normalize(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export class NameMemory {
    private names: KnownName[];

    constructor(private readonly storage: Storage | undefined = safeStorage()) {
        this.names = this.load();
    }

    /** Noms dont un mot commence par la saisie (sans tenir compte des accents ni des majuscules) */
    suggest(query: string, limit = 6): KnownName[] {
        const q = normalize(query);
        if (q.length < 2) {
            return [];
        }
        const starts = (n: KnownName) => normalize(n.name).startsWith(q);
        const wordStarts = (n: KnownName) => normalize(n.name).split(/[\s-]+/).some(w => w.startsWith(q));
        return [...this.names.filter(starts), ...this.names.filter(n => !starts(n) && wordStarts(n))]
            .filter(n => normalize(n.name) !== q || n.link)
            .slice(0, limit);
    }

    /** Retient un nom (et son lien) ; le plus récent passe en tête */
    remember(name: string, link?: string): void {
        const trimmed = name.trim();
        if (!trimmed) {
            return;
        }
        const previous = this.names.find(n => n.name === trimmed);
        const entry: KnownName = { name: trimmed, link: link?.trim() || previous?.link };
        this.names = [entry, ...this.names.filter(n => n.name !== trimmed)].slice(0, MAX_NAMES);
        this.save();
    }

    private load(): KnownName[] {
        try {
            const raw = this.storage?.getItem(KEY);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed)
                ? parsed.filter((n): n is KnownName => typeof n?.name === 'string')
                : [];
        } catch {
            return [];
        }
    }

    private save(): void {
        try {
            this.storage?.setItem(KEY, JSON.stringify(this.names));
        } catch {
            // Stockage indisponible (navigation privée, données bloquées) : les propositions durent le temps de la page
        }
    }
}

function safeStorage(): Storage | undefined {
    try {
        return window.localStorage;
    } catch {
        return undefined;
    }
}
