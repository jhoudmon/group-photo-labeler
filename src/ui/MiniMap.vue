<script setup lang="ts">
// Aperçu de la photo entière quand on a zoomé : zone affichée encadrée, visages sans nom en orange ;
// un clic ou un glisser dans l'aperçu y amène la vue
import { computed, ref } from 'vue';
import { session } from '../state/session';
import type { ViewportControl } from './viewport';

const props = defineProps<{ viewport: ViewportControl; small?: boolean }>();
const view = props.viewport.view;
const box = ref<HTMLDivElement>();

const size = computed(() => {
    // plus petit sur téléphone
    const [maxW, maxH] = props.small ? [120, 90] : [200, 140];
    const ratio = Math.min(maxW / view.imageWidth, maxH / view.imageHeight);
    return { width: view.imageWidth * ratio, height: view.imageHeight * ratio };
});

const visible = computed(() => view.scale > props.viewport.fitScale() * 1.15);

const windowStyle = computed(() => {
    const full = { w: view.imageWidth * view.scale, h: view.imageHeight * view.scale };
    const x0 = Math.max(0, -view.x / full.w);
    const y0 = Math.max(0, -view.y / full.h);
    const x1 = Math.min(1, (view.frameWidth - view.x) / full.w);
    const y1 = Math.min(1, (view.frameHeight - view.y) / full.h);
    return {
        left: `${x0 * 100}%`, top: `${y0 * 100}%`,
        width: `${Math.max(0, x1 - x0) * 100}%`, height: `${Math.max(0, y1 - y0) * 100}%`,
    };
});

const unnamed = computed(() => session.faces.filter(f => !f.name).map(f => ({
    id: f.id,
    style: { left: `${f.area.x * 100}%`, top: `${f.area.y * 100}%` },
})));

let dragging = false;

function goTo(event: PointerEvent) {
    const rect = box.value!.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    props.viewport.centerOn(nx, ny);
}

function onDown(event: PointerEvent) {
    dragging = true;
    box.value!.setPointerCapture(event.pointerId);
    goTo(event);
}

function onMove(event: PointerEvent) {
    if (dragging) {
        goTo(event);
    }
}
</script>

<template>
  <div v-if="visible" class="minimap" @pointerdown.stop @wheel.stop @dblclick.stop>
    <span v-if="!small" class="caption">Aperçu · {{ session.faces.length }} visages</span>
    <div
      ref="box" class="map" role="img" aria-label="Photo entière, zone affichée encadrée"
      :style="{ width: `${size.width}px`, height: `${size.height}px` }"
      @pointerdown="onDown" @pointermove="onMove" @pointerup="dragging = false" @pointercancel="dragging = false"
    >
      <img :src="session.url" alt="" draggable="false">
      <span v-for="dot in unnamed" :key="dot.id" class="dot" :style="dot.style" />
      <span class="window" :style="windowStyle" />
    </div>
  </div>
</template>

<style scoped>
.minimap {
  position: absolute; right: 16px; top: 16px; background: rgba(255, 255, 255, 0.95); border-radius: 10px; padding: 8px;
  display: flex; flex-direction: column; gap: 6px; cursor: auto;
}
.caption { font-size: 12px; font-weight: 600; color: var(--ink-2); }
.map { position: relative; overflow: hidden; border-radius: 4px; cursor: pointer; touch-action: none; }
.map img { width: 100%; height: 100%; display: block; pointer-events: none; }
.dot { position: absolute; width: 4px; height: 4px; margin: -2px 0 0 -2px; border-radius: 2px; background: var(--unnamed); pointer-events: none; }
.window {
  position: absolute; box-sizing: border-box; border: 2px solid var(--selected); background: rgba(242, 179, 61, 0.15);
  pointer-events: none;
}
</style>
