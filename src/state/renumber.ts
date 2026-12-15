// Aperçu de la renumérotation : rien n'est modifié tant qu'on n'a pas appliqué

import { computed, reactive } from 'vue';
import { computedRows, moveToNeighbourRow, numberingFromRows, type Renumbered } from '../domain/renumbering';
import { inferRows } from '../domain/numbering';
import { changed, session } from './session';

/** Couleurs des rangs, distinctes aussi par leur clarté (les étiquettes R1, R2… les complètent) */
export const ROW_COLORS = ['#f2b33d', '#7fd1c7', '#f48fb1', '#9db8ff', '#ffffff', '#c5e17a'];

export function rowColor(row: number): string {
    return ROW_COLORS[(row - 1) % ROW_COLORS.length];
}

export const preview = reactive({
    active: false,
    /** Visages de l'aperçu (dans l'ordre de session.faces) et rang de chacun (0 = haut) */
    ids: [] as number[],
    rowOf: [] as number[],
    /** Visages choisis pour changer de rang */
    selected: [] as number[],
    /** Rang mis en avant (1 = haut), ou aucun */
    focusRow: undefined as number | undefined,
    /** Visages changés de rang dans l'aperçu (tous après « Recalculer ») */
    moved: [] as number[],
});

function areas() {
    return preview.ids.map(id => session.faces.find(f => f.id === id)!.area);
}

/** Nouveau numéro et rang de chaque visage, par identifiant */
export const proposal = computed(() => {
    const map = new Map<number, Renumbered>();
    if (!preview.active) {
        return map;
    }
    numberingFromRows(areas(), preview.rowOf).forEach((n, i) => map.set(preview.ids[i], n));
    return map;
});

export interface RowSummary {
    row: number;
    count: number;
    from: number;
    to: number;
    color: string;
}

export const rowSummaries = computed<RowSummary[]>(() => {
    const rows = new Map<number, RowSummary>();
    for (const n of proposal.value.values()) {
        const summary = rows.get(n.row) ?? { row: n.row, count: 0, from: Infinity, to: 0, color: rowColor(n.row) };
        summary.count++;
        summary.from = Math.min(summary.from, n.number);
        summary.to = Math.max(summary.to, n.number);
        rows.set(n.row, summary);
    }
    return [...rows.values()].sort((a, b) => a.row - b.row);
});

/** L'aperçu part des rangs connus (corrigés à la main) ; seuls les visages sans rang sont placés par le calcul */
export function startRenumber(): void {
    preview.ids = session.faces.map(f => f.id);
    preview.rowOf = inferRows(session.faces.map(f => f.area), session.faces.map(f => f.row), session.width, session.height);
    preview.selected = [];
    preview.focusRow = undefined;
    preview.moved = [];
    preview.active = true;
}

/** Abandonne les rangs connus et repart du calcul */
export function recomputeRows(): void {
    preview.rowOf = computedRows(session.faces.map(f => f.area), session.width, session.height);
    preview.moved = [...preview.ids];
    preview.selected = [];
    preview.focusRow = undefined;
}

export function cancelRenumber(): void {
    preview.active = false;
    preview.selected = [];
}

export function applyRenumber(): void {
    const context = session.immich;
    if (context) {
        context.rowsTouched = true;
        const moved = session.faces.filter(f => f.locked && f.immichId && preview.moved.includes(f.id)).map(f => f.immichId!);
        context.moved = [...new Set([...context.moved, ...moved])];
    }
    for (const face of session.faces) {
        const n = proposal.value.get(face.id);
        if (n) {
            face.number = n.number;
            face.row = n.row;
        }
    }
    changed();
    cancelRenumber();
}

/** Choisit un visage ; avec Maj, l'ajoute ou le retire du choix */
export function toggleSelected(id: number, add: boolean): void {
    if (!add) {
        preview.selected = [id];
    } else if (preview.selected.includes(id)) {
        preview.selected = preview.selected.filter(s => s !== id);
    } else {
        preview.selected = [...preview.selected, id];
    }
}

export function moveSelected(delta: -1 | 1): void {
    const indices = preview.selected.map(id => preview.ids.indexOf(id)).filter(i => i >= 0);
    preview.rowOf = moveToNeighbourRow(preview.rowOf, indices, delta);
    preview.moved = [...new Set([...preview.moved, ...preview.selected])];
    // le rang mis en avant suit les visages déplacés
    if (preview.focusRow !== undefined && indices.length > 0) {
        preview.focusRow = preview.rowOf[indices[0]] + 1;
    }
}

export function focusRow(row: number): void {
    preview.focusRow = preview.focusRow === row ? undefined : row;
}
