<script setup lang="ts">
// Menu « Exporter » : photo numérotée ou photo légendée
import { nextTick, onBeforeUnmount, ref } from 'vue';

export type ExportKind = 'numbered' | 'captioned';

defineProps<{ busy: boolean }>();
const emit = defineEmits<{ export: [kind: ExportKind] }>();

const open = ref(false);
const root = ref<HTMLElement>();
const first = ref<HTMLButtonElement>();

async function toggle() {
    open.value = !open.value;
    if (open.value) {
        document.addEventListener('pointerdown', onOutside, true);
        await nextTick();
        first.value?.focus();
    } else {
        close();
    }
}

function close() {
    open.value = false;
    document.removeEventListener('pointerdown', onOutside, true);
}

function onOutside(event: PointerEvent) {
    if (!root.value?.contains(event.target as Node)) {
        close();
    }
}

function choose(kind: ExportKind) {
    close();
    emit('export', kind);
}

onBeforeUnmount(close);
</script>

<template>
  <div ref="root" class="menu" @keydown.esc="close">
    <button type="button" aria-haspopup="menu" :aria-expanded="open" :disabled="busy" @click="toggle">
      {{ busy ? 'Export en cours…' : 'Exporter' }}
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6" /></svg>
    </button>
    <div v-if="open" class="items" role="menu">
      <button ref="first" type="button" role="menuitem" @click="choose('numbered')">
        <span class="label">Photo numérotée</span>
        <span class="detail">Un numéro sous chaque visage</span>
      </button>
      <button type="button" role="menuitem" @click="choose('captioned')">
        <span class="label">Photo légendée</span>
        <span class="detail">Numéros, et sous la photo : titre, lieu, date et noms rang par rang</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.menu { position: relative; }
.menu > button {
  height: 40px; padding: 0 12px 0 14px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer; display: flex; align-items: center; gap: 6px;
}
.menu > button:hover { background: var(--surface-2); }
.menu > button:disabled { opacity: 0.6; cursor: default; }
.items {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 20; width: 300px; padding: 6px; box-sizing: border-box;
  background: var(--surface); border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.14);
  display: flex; flex-direction: column; gap: 2px;
}
.items button {
  display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; min-height: 44px;
  border: 0; border-radius: 8px; background: transparent; font: inherit; text-align: left; cursor: pointer; color: var(--ink);
}
.items button:hover, .items button:focus-visible { background: var(--surface-2); }
.label { font-size: 14px; font-weight: 600; }
.detail { font-size: 12px; color: var(--muted); line-height: 1.4; }
</style>
