<script setup lang="ts">
// La photo et ses visages : zoom (molette, pincement, double-clic, boutons), déplacement (glisser),
// ajout d'un visage (clic sur un endroit libre, ou Maj + glisser pour tracer son cadre ; appui long au toucher),
// déplacement et redimensionnement du visage choisi, saisie de son nom.
// Sur téléphone (`compact`) : toucher un endroit libre n'ajoute rien (on y déplace la photo), seul l'appui long ajoute ;
// la saisie se fait dans le panneau du bas (FaceSheet), géré par la visionneuse.
// En consultation (`readOnly`) : rien ne s'ajoute, ne se déplace ni ne se saisit ; un visage touché montre son nom et ce
// que le visiteur peut proposer ; « Signaler un visage » pose un cadre d'un toucher, que le visiteur ajuste
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { addFace, addSignalledFace, moveFace, nextUnnamed, removeFace, session, updateFace, type EditFace } from '../state/session';
import VisitorFaceBlock from '../suggestions/VisitorFaceBlock.vue';
import { visitor } from '../suggestions/visitor';
import { visitorUi } from '../suggestions/ui';
import type { ViewportControl } from './viewport';
import FaceEditor from './FaceEditor.vue';
import ImmichFaceEditor from '../edition/ImmichFaceEditor.vue';
import MiniMap from './MiniMap.vue';
import { DISPLAY_MODES, displayMode } from './display';
import { moveSelected, preview, proposal, rowColor, toggleSelected } from '../state/renumber';
import { fitNewFace } from '../state/autoFrame';

/** hoverId : visage survolé dans la liste de droite */
const props = defineProps<{ viewport: ViewportControl; selectedId?: number; hoverId?: number; compact?: boolean; readOnly?: boolean }>();
const emit = defineEmits<{ select: [id: number | undefined] }>();

const frame = ref<HTMLDivElement>();
const view = props.viewport.view;
const editor = ref<InstanceType<typeof FaceEditor>>();

/** Hauteur à l'écran d'un visage, en pixels : cadre fin en dessous ; noms (position « Noms ») à partir de */
const THIN_BELOW = 16;
const NAME_FROM = 30;
const CLICK_TOLERANCE = 5;
/** Appui long qui ajoute un visage, en millisecondes */
const LONG_PRESS = 550;
/** Sur téléphone, taille à l'écran d'un visage à partir de laquelle ses poignées s'affichent */
const HANDLES_FROM = 48;

/** Visage survolé sur la photo */
const hovered = ref<number>();

const selected = computed(() => session.faces.find(f => f.id === props.selectedId));
/** Lien d'un visage, ouvrable seulement s'il mène à une page web */
const selectedLink = computed(() => {
    const link = selected.value?.link.trim() ?? '';
    return /^https?:\/\/\S+$/i.test(link) ? link : '';
});

function screenRect(face: EditFace) {
    const w = face.area.w * view.imageWidth * view.scale;
    const h = face.area.h * view.imageHeight * view.scale;
    return {
        left: (face.area.x * view.imageWidth) * view.scale + view.x - w / 2,
        top: (face.area.y * view.imageHeight) * view.scale + view.y - h / 2,
        width: w,
        height: h,
    };
}

const shownFaces = computed(() => session.faces
    .map(face => ({ face, rect: screenRect(face) }))
    .filter(({ rect }) => rect.left + rect.width > -40 && rect.top + rect.height > -40
        && rect.left < view.frameWidth + 40 && rect.top < view.frameHeight + 40)
    .map(({ face, rect }) => {
        const style = { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` };
        if (preview.active) {
            const n = proposal.value.get(face.id);
            const row = n?.row ?? 1;
            const chosen = preview.selected.includes(face.id);
            const inFocus = preview.focusRow === undefined || preview.focusRow === row;
            return {
                face,
                isSelected: false,
                highlighted: chosen,
                hidden: false,
                thin: !chosen && (rect.height < THIN_BELOW || !inFocus),
                showNumber: chosen || rect.height >= THIN_BELOW || (preview.focusRow === row && rect.height >= 8),
                showName: false,
                number: n?.number ?? face.number,
                chosen,
                handles: false,
                dimmed: !inFocus && !chosen,
                style: { ...style, borderColor: chosen ? '#ffffff' : rowColor(row), '--row': rowColor(row) },
            };
        }
        const isSelected = face.id === props.selectedId;
        const highlighted = isSelected || face.id === hovered.value || face.id === props.hoverId;
        const mode = displayMode.value;
        return {
            face,
            isSelected,
            highlighted,
            number: face.number,
            chosen: false,
            dimmed: false,
            hidden: mode === 'none' && !highlighted,
            thin: !highlighted && rect.height < THIN_BELOW,
            // au doigt, les poignées cacheraient un petit visage : on zoome d'abord pour redimensionner
            handles: isSelected && (!props.readOnly || editableSignal(face)) && !face.locked && (!props.compact || Math.min(rect.width, rect.height) >= HANDLES_FROM),
            showNumber: highlighted || mode === 'numbers' || mode === 'names',
            showName: highlighted || (mode === 'names' && rect.height >= NAME_FROM),
            style,
        };
    }));

// ---------- aperçu de la renumérotation : un fil par rang, étiquettes des rangs, choix d'un rang ----------

function center(face: EditFace) {
    const r = screenRect(face);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, height: r.height };
}

const rowLines = computed(() => {
    if (!preview.active) {
        return [];
    }
    const byRow = new Map<number, { number: number; face: EditFace }[]>();
    for (const face of session.faces) {
        const n = proposal.value.get(face.id);
        if (n) {
            byRow.set(n.row, [...(byRow.get(n.row) ?? []), { number: n.number, face }]);
        }
    }
    return [...byRow.entries()].sort((a, b) => a[0] - b[0]).map(([row, members]) => {
        const points = members.sort((a, b) => a.number - b.number).map(m => center(m.face));
        const inFocus = preview.focusRow === undefined || preview.focusRow === row;
        // étiquette à gauche du rang, à sa hauteur médiane (un visage mal classé ne la déplace pas)
        const ys = points.map(p => p.y).sort((a, b) => a - b);
        const tagY = ys[Math.floor(ys.length / 2)];
        const tagX = Math.min(...points.map(p => p.left));
        return {
            row,
            color: rowColor(row),
            points: points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
            width: preview.focusRow === row ? 3 : 2,
            opacity: inFocus ? 1 : 0.22,
            tagStyle: {
                left: `${Math.max(4, tagX - 40)}px`, top: `${tagY - 12}px`, background: rowColor(row), opacity: inFocus ? 1 : 0.55,
            },
        };
    });
});

const chosenFaces = computed(() => session.faces.filter(f => preview.selected.includes(f.id)));

const rowPopover = computed(() => {
    const faces = chosenFaces.value;
    if (!preview.active || faces.length === 0) {
        return undefined;
    }
    const rowsOf = faces.map(f => proposal.value.get(f.id)?.row ?? 1);
    const last = Math.max(...[...proposal.value.values()].map(n => n.row));
    const single = faces.length === 1;
    const row = rowsOf[0];
    return {
        title: single
            ? `Visage ${proposal.value.get(faces[0].id)?.number} · classé au rang ${row}`
            : `${faces.length} visages choisis`,
        up: single ? `↑ Rang ${row - 1}` : '↑ Rang du dessus',
        down: single ? `↓ Rang ${row + 1}` : '↓ Rang du dessous',
        canUp: rowsOf.some(r => r > 1),
        canDown: rowsOf.some(r => r < last),
    };
});

function onPreviewKey(event: KeyboardEvent) {
    if (!preview.active || (event.target instanceof HTMLElement && event.target.closest('input, textarea'))) {
        return;
    }
    if (event.key === 'ArrowUp' && preview.selected.length > 0) {
        event.preventDefault();
        moveSelected(-1);
    } else if (event.key === 'ArrowDown' && preview.selected.length > 0) {
        event.preventDefault();
        moveSelected(1);
    } else if (event.key === 'Escape') {
        preview.selected = [];
    }
}

const imageStyle = computed(() => ({
    width: `${view.imageWidth}px`,
    height: `${view.imageHeight}px`,
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
}));

const zoomPercent = computed(() => `${Math.round(view.scale * 100)} %`);

const editorStyle = computed(() => {
    if (!selected.value) {
        return {};
    }
    const rect = screenRect(selected.value);
    const width = 320;
    const room = view.frameWidth - (rect.left + rect.width) - 16;
    let left = room >= width + 12 ? rect.left + rect.width + 14 : rect.left - width - 14;
    left = Math.min(view.frameWidth - width - 8, Math.max(8, left));
    const top = Math.min(Math.max(8, view.frameHeight - 330), Math.max(8, rect.top - 20));
    return { left: `${left}px`, top: `${top}px` };
});

// ---------- gestes ----------

type Gesture =
    | { kind: 'pan'; startX: number; startY: number; lastX: number; lastY: number; moved: boolean; face?: EditFace; longPressed?: boolean }
    | { kind: 'draw'; startX: number; startY: number; x: number; y: number }
    | { kind: 'move'; face: EditFace; startX: number; startY: number; area: EditFace['area']; moved: boolean }
    | { kind: 'resize'; face: EditFace; corner: string; area: EditFace['area'] }
    | { kind: 'pinch'; distance: number; midX: number; midY: number };

const pointers = new Map<number, { x: number; y: number }>();
const gesture = ref<Gesture>();
let pendingClick = 0;
let longPress = 0;

function cancelLongPress() {
    window.clearTimeout(longPress);
}

function local(event: PointerEvent | MouseEvent | WheelEvent) {
    const box = frame.value!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
}

function pinchState() {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
}

function onPointerDown(event: PointerEvent, face?: EditFace, corner?: string) {
    if (event.button !== 0 && event.pointerType === 'mouse') {
        return;
    }
    frame.value!.setPointerCapture(event.pointerId);
    const p = local(event);
    pointers.set(event.pointerId, p);
    if (pointers.size === 2) {
        cancelLongPress();
        gesture.value = { kind: 'pinch', ...pinchState() };
        return;
    }
    if (preview.active) {
        gesture.value = { kind: 'pan', startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false, face };
    } else if (props.readOnly && !(face && editableSignal(face) && (corner || face.id === props.selectedId))) {
        gesture.value = { kind: 'pan', startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false, face };
    } else if (corner && face && !face.locked) {
        gesture.value = { kind: 'resize', face, corner, area: { ...face.area } };
    } else if (event.shiftKey && !props.readOnly) {
        gesture.value = { kind: 'draw', startX: p.x, startY: p.y, x: p.x, y: p.y };
    } else if (face && face.id === props.selectedId && !face.locked) {
        gesture.value = { kind: 'move', face, startX: p.x, startY: p.y, area: { ...face.area }, moved: false };
    } else {
        const pan: Gesture = { kind: 'pan', startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false, face };
        gesture.value = pan;
        if (!face && (props.compact || event.pointerType !== 'mouse')) {
            startLongPress(p);
        }
    }
}

/** Appui long sur un endroit libre : ajoute un visage (au toucher, et seule façon d'en ajouter sur téléphone) */
function startLongPress(p: { x: number; y: number }) {
    cancelLongPress();
    longPress = window.setTimeout(() => {
        const g = gesture.value;
        if (g?.kind !== 'pan' || g.moved || pointers.size !== 1) {
            return;
        }
        const point = props.viewport.toImage(p.x, p.y);
        if (!inside(point)) {
            return;
        }
        g.longPressed = true;
        navigator.vibrate?.(15);
        addAt(point);
    }, LONG_PRESS);
}

function addAt(point: { x: number; y: number }) {
    const face = addFace(point);
    emit('select', face.id);
    fitNewFace(face.id);
}

function onPointerMove(event: PointerEvent) {
    if (!pointers.has(event.pointerId)) {
        return;
    }
    const p = local(event);
    pointers.set(event.pointerId, p);
    const g = gesture.value;
    if (!g) {
        return;
    }
    const perPixelX = 1 / (view.imageWidth * view.scale);
    const perPixelY = 1 / (view.imageHeight * view.scale);
    if (g.kind === 'pinch' && pointers.size === 2) {
        const now = pinchState();
        props.viewport.panBy(now.midX - g.midX, now.midY - g.midY);
        props.viewport.zoomAt(now.midX, now.midY, now.distance / g.distance);
        Object.assign(g, now);
    } else if (g.kind === 'pan') {
        if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) < CLICK_TOLERANCE) {
            return;
        }
        g.moved = true;
        cancelLongPress();
        props.viewport.panBy(p.x - g.lastX, p.y - g.lastY);
        g.lastX = p.x;
        g.lastY = p.y;
    } else if (g.kind === 'draw') {
        g.x = p.x;
        g.y = p.y;
    } else if (g.kind === 'move') {
        if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) < CLICK_TOLERANCE) {
            return;
        }
        g.moved = true;
        moveFace(g.face, { ...g.area, x: g.area.x + (p.x - g.startX) * perPixelX, y: g.area.y + (p.y - g.startY) * perPixelY });
    } else if (g.kind === 'resize') {
        const point = props.viewport.toImage(p.x, p.y);
        const a = g.area;
        const fixedX = g.corner.includes('w') ? a.x + a.w / 2 : a.x - a.w / 2;
        const fixedY = g.corner.includes('n') ? a.y + a.h / 2 : a.y - a.h / 2;
        const minW = 8 * perPixelX;
        const minH = 8 * perPixelY;
        const w = Math.max(minW, Math.abs(point.x - fixedX));
        const h = Math.max(minH, Math.abs(point.y - fixedY));
        const x = g.corner.includes('w') ? fixedX - w / 2 : fixedX + w / 2;
        const y = g.corner.includes('n') ? fixedY - h / 2 : fixedY + h / 2;
        moveFace(g.face, { x, y, w, h });
    }
}

function onPointerUp(event: PointerEvent) {
    const p = local(event);
    pointers.delete(event.pointerId);
    cancelLongPress();
    const g = gesture.value;
    if (g?.kind === 'pinch') {
        // Le doigt restant ne doit ni ajouter un visage ni déplacer brusquement la photo
        gesture.value = pointers.size === 1
            ? { kind: 'pan', startX: 0, startY: 0, lastX: [...pointers.values()][0].x, lastY: [...pointers.values()][0].y, moved: true }
            : undefined;
        return;
    }
    gesture.value = undefined;
    if (!g || (g.kind === 'pan' && g.longPressed)) {
        return;
    }
    if (g.kind === 'pan' && !g.moved && preview.active) {
        if (g.face) {
            toggleSelected(g.face.id, event.shiftKey);
        } else {
            preview.selected = [];
        }
    } else if (g.kind === 'pan' && !g.moved) {
        if (g.face) {
            choose(g.face);
        } else {
            clickOnPhoto(p.x, p.y);
        }
    } else if (g.kind === 'move' && !g.moved) {
        choose(g.face);
    } else if (g.kind === 'draw') {
        const w = Math.abs(g.x - g.startX);
        const h = Math.abs(g.y - g.startY);
        if (w >= 8 && h >= 8) {
            const center = props.viewport.toImage((g.x + g.startX) / 2, (g.y + g.startY) / 2);
            if (inside(center)) {
                const face = addFace(center, { w: w / (view.imageWidth * view.scale), h: h / (view.imageHeight * view.scale) });
                emit('select', face.id);
            }
        }
    }
}

/** Consultation : visage signalé par le visiteur, pas encore envoyé (son cadre se déplace et se redimensionne) */
function editableSignal(face: EditFace): boolean {
    return !!face.suggestion && !face.locked;
}

function inside(point: { x: number; y: number }) {
    return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

/** Clic sur un endroit libre : ferme la saisie en cours, sinon ajoute un visage (après le délai d'un double-clic) */
function clickOnPhoto(x: number, y: number) {
    if (props.readOnly && visitorUi.signalling) {
        const point = props.viewport.toImage(x, y);
        if (inside(point)) {
            const face = addSignalledFace(point);
            visitorUi.signalling = false;
            emit('select', face.id);
            fitNewFace(face.id);
        }
        return;
    }
    if (selected.value) {
        closeEditor();
        return;
    }
    if (props.compact || props.readOnly) {
        return;
    }
    const point = props.viewport.toImage(x, y);
    if (!inside(point)) {
        return;
    }
    window.clearTimeout(pendingClick);
    pendingClick = window.setTimeout(() => addAt(point), 260);
}

function onDoubleClick(event: MouseEvent) {
    if (preview.active && (event.target as HTMLElement).closest('.face')) {
        return;
    }
    window.clearTimeout(pendingClick);
    const p = local(event);
    props.viewport.zoomAt(p.x, p.y, 2);
}

function onWheel(event: WheelEvent) {
    const p = local(event);
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    props.viewport.zoomAt(p.x, p.y, Math.exp(-delta * 0.0015));
}

const drawingStyle = computed(() => {
    const g = gesture.value;
    if (g?.kind !== 'draw') {
        return undefined;
    }
    return {
        left: `${Math.min(g.x, g.startX)}px`,
        top: `${Math.min(g.y, g.startY)}px`,
        width: `${Math.abs(g.x - g.startX)}px`,
        height: `${Math.abs(g.y - g.startY)}px`,
    };
});

// ---------- saisie ----------

function applyEditor() {
    const face = selected.value;
    const current = editor.value?.current();
    if (face && current) {
        updateFace(face, current.name, current.link);
    }
}

function choose(face: EditFace) {
    if (face.id === props.selectedId) {
        return;
    }
    applyEditor();
    emit('select', face.id);
}

function closeEditor() {
    applyEditor();
    emit('select', undefined);
}

function goTo(face: EditFace | undefined) {
    emit('select', face?.id);
    if (face) {
        props.viewport.centerOn(face.area.x, face.area.y, face.area.h);
    }
}

function onNext(name: string, link: string) {
    const face = selected.value;
    if (!face) {
        return;
    }
    updateFace(face, name, link);
    goTo(nextUnnamed(face));
}

function onSkip() {
    goTo(nextUnnamed(selected.value));
}

function onClose(name: string, link: string) {
    if (selected.value) {
        updateFace(selected.value, name, link);
    }
    emit('select', undefined);
}

function onRemove() {
    if (selected.value) {
        removeFace(selected.value);
    }
    emit('select', undefined);
}

// ---------- taille du cadre ----------

let observer: ResizeObserver | undefined;
onMounted(() => {
    observer = new ResizeObserver(() => {
        const box = frame.value!.getBoundingClientRect();
        props.viewport.resize(box.width, box.height, session.width, session.height);
    });
    observer.observe(frame.value!);
    window.addEventListener('keydown', onPreviewKey);
});
onBeforeUnmount(() => {
    observer?.disconnect();
    window.removeEventListener('keydown', onPreviewKey);
    window.clearTimeout(pendingClick);
    cancelLongPress();
});

defineExpose({ applyEditor });
</script>

<template>
  <div
    ref="frame" class="stage" :class="{ panning: gesture?.kind === 'pan' && gesture.moved }"
    @pointerdown="onPointerDown($event)" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointercancel="onPointerUp"
    @wheel.prevent="onWheel" @dblclick="onDoubleClick"
  >
    <img class="photo" :src="session.url" alt="" draggable="false" :style="imageStyle">

    <div
      v-for="item in shownFaces" :key="item.face.id" class="face"
      :class="{ signalled: !!item.face.suggestion, unnamed: !item.face.name && !preview.active, pending: !!session.immich && !item.face.locked && !item.face.fromFile && !preview.active, 'from-file': !!session.immich && !!item.face.fromFile && !item.face.locked && !preview.active, selected: item.isSelected, highlighted: item.highlighted, hidden: item.hidden, thin: item.thin, chosen: item.chosen, dimmed: item.dimmed, preview: preview.active }"
      :style="item.style"
      @pointerdown.stop="onPointerDown($event, item.face)"
      @pointerenter="hovered = item.face.id" @pointerleave="hovered === item.face.id && (hovered = undefined)"
    >
      <span v-if="item.showNumber" class="badge">{{ item.face.suggestion ? '+' : item.number }}</span>
      <span v-if="item.showName" class="chip">{{ item.face.name || '?' }}</span>
      <template v-if="item.handles">
        <span
          v-for="corner in ['ne', 'sw', 'se']" :key="corner" class="handle" :class="corner"
          @pointerdown.stop="onPointerDown($event, item.face, corner)"
        />
      </template>
    </div>

    <div v-if="drawingStyle" class="drawing" :style="drawingStyle" />

    <template v-if="preview.active">
      <svg class="threads" aria-hidden="true">
        <polyline
          v-for="line in rowLines" :key="line.row" :points="line.points" fill="none" :stroke="line.color"
          :stroke-width="line.width" :stroke-opacity="line.opacity" stroke-linejoin="round" stroke-linecap="round"
        />
      </svg>
      <span v-for="line in rowLines" :key="`tag-${line.row}`" class="row-tag" :style="line.tagStyle">R{{ line.row }}</span>
      <div v-if="rowPopover" class="row-popover" @pointerdown.stop @dblclick.stop @wheel.stop>
        <span class="row-title">{{ rowPopover.title }}</span>
        <div class="row-buttons">
          <button type="button" :disabled="!rowPopover.canUp" @click="moveSelected(-1)">{{ rowPopover.up }}</button>
          <button type="button" :disabled="!rowPopover.canDown" @click="moveSelected(1)">{{ rowPopover.down }}</button>
        </div>
        <span class="row-hint">Touches ↑ et ↓ · Maj + clic pour choisir plusieurs visages</span>
      </div>
    </template>

    <FaceEditor
      v-if="selected && !preview.active && !compact && !readOnly && !session.immich" ref="editor" :face="selected" :style="editorStyle"
      @next="onNext" @skip="onSkip" @close="onClose" @remove="onRemove"
    />
    <ImmichFaceEditor
      v-if="selected && !preview.active && !compact && session.immich" :face="selected" :style="editorStyle"
      @close="emit('select', undefined)" @remove="onRemove"
    />
    <section
      v-if="selected && !compact && readOnly" class="face-card" :style="editorStyle" :aria-label="`Visage ${selected.number}`"
      @pointerdown.stop @dblclick.stop @wheel.stop
    >
      <div class="who">
        <span class="card-number">{{ selected.suggestion ? '+' : selected.number }}</span>
        <div class="card-text">
          <span v-if="selected.suggestion" class="card-name">Visage signalé</span>
          <span v-else class="card-name" :class="{ unnamed: !selected.name }">{{ selected.name || 'Sans nom' }}</span>
          <span v-if="selected.row" class="card-row">Rang {{ selected.row }}</span>
        </div>
        <button type="button" class="card-close" aria-label="Fermer" @click="emit('select', undefined)">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <a v-if="selectedLink" class="card-link" :href="selectedLink" target="_blank" rel="noopener noreferrer">Ouvrir la fiche</a>
      <VisitorFaceBlock v-if="visitor.enabled" :face="selected" @close="emit('select', undefined)" />
    </section>

    <div class="zoom" :class="{ compact }" @pointerdown.stop @dblclick.stop>
      <button type="button" aria-label="Réduire le zoom" @click="viewport.zoomBy(1 / 1.6)">−</button>
      <span v-if="!compact" class="level">{{ zoomPercent }}</span>
      <button type="button" class="text" @click="viewport.fit()">Ajuster</button>
      <button type="button" aria-label="Augmenter le zoom" @click="viewport.zoomBy(1.6)">+</button>
      <span v-if="!preview.active" class="separator" aria-hidden="true" />
      <label v-if="!preview.active && compact" class="mode-select">
        <span>Afficher</span>
        <select v-model="displayMode">
          <option v-for="m in DISPLAY_MODES" :key="m.value" :value="m.value">{{ m.label }}</option>
        </select>
      </label>
      <div v-else-if="!preview.active" class="modes" role="group" aria-label="Afficher sur la photo">
        <button
          v-for="m in DISPLAY_MODES" :key="m.value" type="button" class="text" :aria-pressed="displayMode === m.value"
          @click="displayMode = m.value"
        >
          {{ m.label }}
        </button>
      </div>
    </div>
    <div class="hint" @pointerdown.stop>
      <template v-if="preview.active">
        Le fil relie les visages d’un rang dans l’ordre des numéros · <strong>Clic</strong> : changer un visage de rang · Zoomez pour lire les numéros
      </template>
      <template v-else-if="readOnly && visitorUi.signalling">
        <strong>Touchez le visage oublié</strong>, de préférence sur le nez · Échap&nbsp;: annuler
      </template>
      <template v-else-if="readOnly">
        <strong>Glisser</strong> : déplacer · <strong>Clic sur un visage</strong> : voir son nom<template v-if="visitor.enabled"> ou proposer un nom</template>
      </template>
      <template v-else-if="session.immich">
        <strong>Clic</strong> : ajouter un visage · <strong>Maj + glisser</strong> : tracer un cadre · Les visages d’Immich ne se déplacent pas
      </template>
      <template v-else>
        <strong>Glisser</strong> : déplacer · <strong>Clic</strong> : ajouter un visage · <strong>Maj + glisser</strong> : tracer un cadre
      </template>
    </div>
    <MiniMap :viewport="viewport" :small="compact" />
  </div>
</template>

<style scoped>
.stage {
  position: relative; overflow: hidden; background: var(--stage); touch-action: none; user-select: none;
  cursor: grab; height: 100%;
}
.stage.panning { cursor: grabbing; }
.photo {
  position: absolute; left: 0; top: 0; transform-origin: 0 0; max-width: none;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.35); pointer-events: none;
}
.face {
  position: absolute; box-sizing: border-box; border: 2px solid rgba(255, 255, 255, 0.92); border-radius: 4px;
  cursor: pointer;
}
.face.thin { border-width: 1px; border-radius: 2px; }
.face.hidden, .face.hidden.unnamed { border-color: transparent; }
.face.highlighted:not(.selected) { border-width: 3px; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35); z-index: 1; }
.face.unnamed { border-color: var(--unnamed); }
/* photo d'Immich : visage ajouté, pas encore enregistré ; visage venu du fichier, absent d'Immich */
.face.pending { border-style: dashed; border-color: #f2c94c; }
.face.from-file { border-style: dashed; border-color: #b39ddb; }
.face.signalled { border-style: dashed; border-color: #f2994a; }
.face.selected { border: 3px solid var(--selected); cursor: move; z-index: 2; }
.badge {
  position: absolute; left: -12px; top: -12px; min-width: 24px; height: 24px; padding: 0 5px; box-sizing: border-box;
  border-radius: 12px; display: flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700; background: #fff; color: var(--ink); pointer-events: none;
}
.face.unnamed .badge { background: var(--unnamed-soft); color: var(--unnamed-ink); }
.face.selected .badge { background: var(--selected); color: var(--ink); }
.chip {
  position: absolute; left: 50%; top: calc(100% + 5px); transform: translateX(-50%); white-space: nowrap;
  font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 4px;
  background: rgba(20, 18, 16, 0.8); color: #fff; pointer-events: none;
}
.face.unnamed .chip { background: var(--unnamed-soft); color: var(--unnamed-ink); }
.handle {
  position: absolute; width: 14px; height: 14px; box-sizing: border-box; background: #fff; border: 2px solid var(--selected);
  border-radius: 3px; touch-action: none;
}
.handle.ne { right: -8px; top: -8px; cursor: nesw-resize; }
.handle.sw { left: -8px; bottom: -8px; cursor: nesw-resize; }
.handle.se { right: -8px; bottom: -8px; cursor: nwse-resize; }
.face.preview { cursor: pointer; }
.face.preview .badge { background: var(--row); color: var(--ink); }
.face.dimmed { opacity: 0.3; }
.face.chosen { border: 3px solid #fff; box-shadow: 0 0 0 3px var(--accent); z-index: 2; }
.threads { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.row-tag {
  position: absolute; height: 24px; min-width: 30px; padding: 0 6px; box-sizing: border-box; border-radius: 12px;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: var(--ink);
  pointer-events: none; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
.row-popover {
  /* ancrée en bas à droite : elle ne cache pas les voisins du visage choisi (Maj + clic) */
  position: absolute; right: 16px; bottom: 16px; z-index: 5; width: 280px; box-sizing: border-box; background: var(--surface); border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35); padding: 14px; display: flex; flex-direction: column; gap: 10px; cursor: auto;
}
.row-title { font-size: 14px; font-weight: 700; color: var(--ink); }
.row-buttons { display: flex; gap: 8px; }
.row-buttons button {
  flex: 1 1 0; height: 44px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.row-buttons button:hover:not(:disabled) { border-color: var(--accent); background: var(--accent-soft); }
.row-buttons button:disabled { opacity: 0.45; cursor: default; }
.row-hint { font-size: 12px; color: var(--muted); }
.face-card {
  position: absolute; z-index: 5; width: 320px; box-sizing: border-box; background: var(--surface); border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35); padding: 12px 8px 12px 14px; display: flex; flex-direction: column; gap: 10px; cursor: auto;
}
.face-card .who { display: flex; align-items: center; gap: 12px; }
.card-number {
  flex: 0 0 auto; min-width: 34px; height: 34px; padding: 0 6px; box-sizing: border-box; border-radius: 17px;
  display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; background: var(--selected);
}
.card-text { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
.card-name { font-size: 17px; font-weight: 700; color: var(--ink); overflow-wrap: anywhere; }
.card-name.unnamed { color: var(--unnamed-ink); font-style: italic; font-weight: 600; }
.card-row { font-size: 13px; color: var(--muted); }
.card-close {
  flex: 0 0 auto; width: 40px; height: 40px; border: 0; background: transparent; border-radius: 8px; color: var(--muted);
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.card-link { margin-right: 6px; min-height: 40px; display: flex; align-items: center; justify-content: center; border-radius: 8px; background: var(--accent); color: #fff; font-weight: 600; font-size: 14px; text-decoration: none; }
.drawing { position: absolute; border: 2px dashed var(--selected); background: rgba(242, 179, 61, 0.12); pointer-events: none; }
.zoom {
  position: absolute; left: 16px; bottom: 16px; display: flex; align-items: center; gap: 2px;
  background: rgba(255, 255, 255, 0.95); border-radius: 10px; padding: 4px; cursor: auto;
}
.zoom button {
  min-width: 44px; height: 44px; border: 0; background: transparent; border-radius: 8px; cursor: pointer;
  font: inherit; font-size: 20px; color: var(--ink);
}
.zoom button.text { font-size: 14px; padding: 0 8px; }
.zoom button:hover { background: var(--surface-2); }
.separator { width: 1px; height: 28px; background: var(--line); margin: 0 4px; }
.modes { display: flex; gap: 2px; }
.zoom .modes button[aria-pressed='true'] { background: var(--accent-soft); color: var(--accent-ink); font-weight: 600; }
.level { min-width: 56px; text-align: center; font-size: 14px; font-weight: 600; color: var(--ink); }
.hint {
  position: absolute; left: 16px; top: 16px; max-width: 440px; background: rgba(20, 18, 16, 0.82); color: #f4f2ee;
  font-size: 13px; line-height: 1.45; padding: 10px 14px; border-radius: 10px; cursor: auto;
}
@media (max-width: 900px) { .hint { display: none; } }
.zoom.compact { left: 8px; bottom: 8px; }
.mode-select { display: flex; align-items: center; gap: 6px; padding: 0 6px; font-size: 13px; color: var(--muted); }
.mode-select select {
  height: 36px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface);
  font: inherit; font-size: 15px; color: var(--ink); padding: 0 6px;
}
/* au doigt, des poignées plus grandes pour redimensionner */
@media (pointer: coarse) {
  .handle { width: 24px; height: 24px; }
  .handle.ne { right: -13px; top: -13px; }
  .handle.sw { left: -13px; bottom: -13px; }
  .handle.se { right: -13px; bottom: -13px; }
}
</style>
