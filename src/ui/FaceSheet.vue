<script setup lang="ts">
// Téléphone : panneau du bas pour le visage touché — numéro, nom, rang, « Ouvrir la fiche » ;
// « Corriger le nom ou le lien » ouvre la saisie dans le même panneau ; en consultation (`readOnly`), pas de saisie
import { computed, ref, watch } from 'vue';
import FaceEditor from './FaceEditor.vue';
import type { EditFace } from '../state/session';
import VisitorFaceBlock from '../suggestions/VisitorFaceBlock.vue';
import { visitor } from '../suggestions/visitor';

const props = defineProps<{ face: EditFace; readOnly?: boolean }>();
const emit = defineEmits<{ close: []; save: [name: string, link: string]; remove: [] }>();

const editing = ref(false);
const editor = ref<InstanceType<typeof FaceEditor>>();

// un autre visage touché : on repart de la fiche (la saisie en cours est gardée par le parent)
watch(() => props.face.id, () => (editing.value = false));

const openableLink = computed(() => (/^https?:\/\/\S+$/i.test(props.face.link.trim()) ? props.face.link.trim() : ''));

function onEditorClose(name: string, link: string) {
    emit('save', name, link);
    editing.value = false;
}

defineExpose({
    /** Saisie en cours, à garder si l'on touche un autre visage ou la photo */
    current: () => (editing.value ? editor.value?.current() : undefined),
});
</script>

<template>
  <section class="sheet" :aria-label="`Visage ${face.number}`" @pointerdown.stop @wheel.stop @dblclick.stop>
    <span class="grip" aria-hidden="true" />
    <FaceEditor v-if="editing" ref="editor" :face="face" sheet @close="onEditorClose" @next="onEditorClose" @skip="editing = false" @remove="emit('remove')" />
    <template v-else>
      <div class="who">
        <span class="number" :class="{ unnamed: !face.name }">{{ face.suggestion ? '+' : face.number }}</span>
        <div class="text">
          <span v-if="face.suggestion" class="name">Visage signalé</span>
          <span v-else class="name" :class="{ unnamed: !face.name }">{{ face.name || 'Sans nom' }}</span>
          <span v-if="face.row" class="row">Rang {{ face.row }}</span>
        </div>
        <button type="button" class="close" aria-label="Fermer" @click="emit('close')">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <a v-if="openableLink" class="primary" :href="openableLink" target="_blank" rel="noopener noreferrer">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
        Ouvrir la fiche
      </a>
      <VisitorFaceBlock v-if="readOnly && visitor.enabled" :face="face" @close="emit('close')" />
      <button v-if="!readOnly" type="button" :class="face.name ? 'secondary' : 'primary'" @click="editing = true">
        {{ face.name ? 'Corriger le nom ou le lien' : 'Nommer ce visage' }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.sheet {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 6; box-sizing: border-box; max-height: 85%; overflow-y: auto;
  padding: 10px 20px calc(20px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 14px;
  background: var(--surface); color: var(--ink); border-radius: 16px 16px 0 0; box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.3);
  cursor: auto;
}
.grip { align-self: center; width: 40px; height: 4px; border-radius: 2px; background: var(--line-strong); }
.who { display: flex; align-items: center; gap: 12px; }
.number {
  flex: 0 0 auto; min-width: 36px; height: 36px; padding: 0 6px; box-sizing: border-box; border-radius: 18px;
  display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700; background: var(--selected);
}
.text { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; }
.name { font-size: 20px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name.unnamed { color: var(--unnamed-ink); font-style: italic; font-weight: 600; }
.row { font-size: 13px; color: var(--muted); }
.close {
  flex: 0 0 auto; width: 44px; height: 44px; border: 0; background: transparent; border-radius: 8px; color: var(--muted);
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.primary, .secondary {
  min-height: 48px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px;
  border-radius: 10px; font: inherit; font-size: 15px; text-decoration: none; cursor: pointer;
}
.primary { border: 0; background: var(--accent); color: #fff; font-weight: 600; }
.secondary { border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); }
</style>
