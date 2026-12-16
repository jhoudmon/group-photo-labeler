<script setup lang="ts">
// Relecture d'un visage signalé : le cadre tracé par le visiteur, sur la photo (agrandie autour de lui), à déplacer ou à
// redimensionner par son coin avant de créer le visage dans Immich. Zones centrées, de 0 à 1, image redressée.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { edition } from '../../edition/flow';

type Area = { x: number; y: number; w: number; h: number };

const props = defineProps<{ photo: string; modelValue: Area }>();
const emit = defineEmits<{ 'update:modelValue': [value: Area] }>();

const BOX = 320;
const url = ref('');
const size = ref<{ w: number; h: number }>();
const error = ref('');
let drag: { kind: 'move' | 'resize'; x: number; y: number; area: Area } | undefined;
/** Zone de la photo montrée, fixée à l'ouverture (le cadre bouge dedans) */
const region = ref<{ left: number; top: number; side: number }>();

onMounted(async () => {
    try {
        const blob = new Blob([(await edition!.original(props.photo)).slice()]);
        url.value = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url.value;
        await image.decode();
        size.value = { w: image.naturalWidth, h: image.naturalHeight };
        const a = props.modelValue;
        const side = Math.min(Math.max(size.value.w, size.value.h), 3.5 * Math.max(a.w * size.value.w, a.h * size.value.h));
        region.value = {
            left: Math.min(Math.max(0, a.x * size.value.w - side / 2), Math.max(0, size.value.w - side)),
            top: Math.min(Math.max(0, a.y * size.value.h - side / 2), Math.max(0, size.value.h - side)),
            side,
        };
    } catch (e) {
        error.value = e instanceof Error ? e.message : String(e);
    }
});
onBeforeUnmount(() => url.value && URL.revokeObjectURL(url.value));

const scale = computed(() => (region.value ? BOX / region.value.side : 1));

const imageStyle = computed(() => {
    if (!size.value || !region.value) {
        return {};
    }
    return {
        width: `${size.value.w * scale.value}px`, height: `${size.value.h * scale.value}px`,
        left: `${-region.value.left * scale.value}px`, top: `${-region.value.top * scale.value}px`,
    };
});

const frameStyle = computed(() => {
    if (!size.value || !region.value) {
        return {};
    }
    const a = props.modelValue;
    return {
        left: `${((a.x - a.w / 2) * size.value.w - region.value.left) * scale.value}px`,
        top: `${((a.y - a.h / 2) * size.value.h - region.value.top) * scale.value}px`,
        width: `${a.w * size.value.w * scale.value}px`,
        height: `${a.h * size.value.h * scale.value}px`,
    };
});

function start(event: PointerEvent, kind: 'move' | 'resize') {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { kind, x: event.clientX, y: event.clientY, area: { ...props.modelValue } };
}

function move(event: PointerEvent) {
    if (!drag || !size.value) {
        return;
    }
    const dx = (event.clientX - drag.x) / scale.value / size.value.w;
    const dy = (event.clientY - drag.y) / scale.value / size.value.h;
    const a = drag.area;
    let next: Area;
    if (drag.kind === 'move') {
        next = { ...a, x: a.x + dx, y: a.y + dy };
    } else {
        // coin bas droit : le coin haut gauche reste en place
        const w = Math.max(0.004, a.w + dx);
        const h = Math.max(0.004, a.h + dy);
        next = { x: a.x - a.w / 2 + w / 2, y: a.y - a.h / 2 + h / 2, w, h };
    }
    const w = Math.min(1, next.w);
    const h = Math.min(1, next.h);
    emit('update:modelValue', {
        w, h, x: Math.min(1 - w / 2, Math.max(w / 2, next.x)), y: Math.min(1 - h / 2, Math.max(h / 2, next.y)),
    });
}

function end() {
    drag = undefined;
}
</script>

<template>
  <div class="adjuster">
    <div class="box" :style="{ width: `${BOX}px`, height: `${BOX}px` }" @pointermove="move" @pointerup="end" @pointercancel="end">
      <img v-if="url && region" :src="url" alt="" draggable="false" :style="imageStyle">
      <div v-if="region" class="frame" :style="frameStyle" @pointerdown.prevent="start($event, 'move')">
        <span class="corner" @pointerdown.stop.prevent="start($event, 'resize')" />
      </div>
      <span v-if="!region && !error" class="loading">Chargement de la photo…</span>
      <span v-if="error" class="loading">{{ error }}</span>
    </div>
    <span class="help">Glissez le cadre, ou tirez son coin en bas à droite.</span>
  </div>
</template>

<style scoped>
.adjuster { display: flex; flex-direction: column; gap: 4px; }
.box { position: relative; overflow: hidden; border-radius: 8px; background: var(--stage); touch-action: none; user-select: none; }
img { position: absolute; max-width: none; pointer-events: none; }
.frame { position: absolute; box-sizing: border-box; border: 2px dashed #f2994a; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4); cursor: move; }
.corner { position: absolute; right: -7px; bottom: -7px; width: 12px; height: 12px; border-radius: 6px; background: #fff; border: 2px solid #f2994a; cursor: nwse-resize; }
.loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; padding: 12px; text-align: center; }
.help { font-size: 12px; color: var(--muted); }
</style>
