<script setup lang="ts">
// Saisie du nom et du lien d'un visage. Entrée : valider et passer au visage suivant sans nom ;
// Tab dans un nom vide : passer sans rien saisir ; Échap : fermer (ce qui est tapé est gardé).
// Dans le panneau du téléphone (`sheet`) : corrections ponctuelles, « Valider » ferme au lieu de passer au suivant
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { names, type EditFace } from '../state/session';
import type { KnownName } from '../domain/names';

const props = defineProps<{ face: EditFace; sheet?: boolean }>();
const emit = defineEmits<{
    /** Garder la saisie et passer au visage suivant sans nom */
    next: [name: string, link: string];
    /** Passer au suivant sans rien changer */
    skip: [];
    /** Garder la saisie et fermer */
    close: [name: string, link: string];
    remove: [];
}>();

const name = ref('');
const link = ref('');
const highlighted = ref(-1);
const nameInput = ref<HTMLInputElement>();
const suggestions = ref<KnownName[]>([]);

function reset() {
    name.value = props.face.name;
    link.value = props.face.link;
    suggestions.value = [];
    highlighted.value = -1;
    nextTick(() => {
        nameInput.value?.focus();
        nameInput.value?.select();
    });
}

watch(() => props.face.id, reset);
onMounted(reset);

function onNameInput() {
    suggestions.value = names.suggest(name.value);
    highlighted.value = suggestions.value.length > 0 ? 0 : -1;
}

function choose(suggestion: KnownName) {
    name.value = suggestion.name;
    if (suggestion.link) {
        link.value = suggestion.link;
    }
    suggestions.value = [];
    highlighted.value = -1;
}

function onNameKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' && suggestions.value.length > 0) {
        event.preventDefault();
        highlighted.value = (highlighted.value + 1) % suggestions.value.length;
    } else if (event.key === 'ArrowUp' && suggestions.value.length > 0) {
        event.preventDefault();
        highlighted.value = (highlighted.value - 1 + suggestions.value.length) % suggestions.value.length;
    } else if (event.key === 'Enter') {
        event.preventDefault();
        if (highlighted.value >= 0 && suggestions.value[highlighted.value]) {
            choose(suggestions.value[highlighted.value]);
        }
        validate();
    } else if (event.key === 'Tab' && !event.shiftKey && name.value.trim() === '' && link.value.trim() === '') {
        event.preventDefault();
        emit('skip');
    } else if (event.key === 'Escape') {
        event.preventDefault();
        if (suggestions.value.length > 0) {
            suggestions.value = [];
        } else {
            emit('close', name.value, link.value);
        }
    }
}

function validate() {
    if (props.sheet) {
        emit('close', name.value, link.value);
    } else {
        emit('next', name.value, link.value);
    }
}

function onLinkKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
        event.preventDefault();
        validate();
    } else if (event.key === 'Escape') {
        event.preventDefault();
        emit('close', name.value, link.value);
    }
}

const openableLink = computed(() => /^https?:\/\/\S+$/i.test(link.value.trim()) ? link.value.trim() : '');

defineExpose({ current: () => ({ name: name.value, link: link.value }) });
</script>

<template>
  <div class="editor" :class="{ sheet }" role="dialog" :aria-label="`Visage ${face.number}`" @pointerdown.stop @wheel.stop @dblclick.stop>
    <div class="head">
      <span class="title">Visage {{ face.number }}</span>
      <button class="icon" type="button" aria-label="Fermer" @click="emit('close', name, link)">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <div class="field">
      <label :for="`nom-${face.id}`">Nom</label>
      <input
        :id="`nom-${face.id}`" ref="nameInput" v-model="name" type="text" autocomplete="off" placeholder="Prénom Nom"
        role="combobox" :aria-expanded="suggestions.length > 0" aria-autocomplete="list"
        @input="onNameInput" @keydown="onNameKey"
      >
      <div v-if="suggestions.length > 0" class="suggestions" role="listbox" aria-label="Noms déjà saisis">
        <div class="caption">Noms déjà saisis</div>
        <div
          v-for="(s, i) in suggestions" :key="s.name" role="option" :aria-selected="i === highlighted"
          :class="{ on: i === highlighted }" @mousedown.prevent="choose(s)"
        >
          <span class="name">{{ s.name }}</span>
          <span class="sub">{{ s.link ? 'avec lien' : 'sans lien' }}</span>
        </div>
      </div>
    </div>
    <div class="field">
      <label :for="`lien-${face.id}`">Lien <span class="muted">(facultatif)</span></label>
      <div class="link-row">
        <input :id="`lien-${face.id}`" v-model="link" type="url" placeholder="https://…" autocomplete="off" @keydown="onLinkKey">
        <a v-if="openableLink" class="icon" :href="openableLink" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir le lien">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
        </a>
      </div>
    </div>
    <div class="actions">
      <button type="button" class="danger" @click="emit('remove')">Retirer ce visage</button>
      <button type="button" class="primary" @click="validate">{{ sheet ? 'Valider' : 'Valider et suivant' }}</button>
    </div>
    <div v-if="!sheet" class="keys">
      <kbd>Entrée</kbd> valider et passer au suivant sans nom · <kbd>Tab</kbd> passer · <kbd>Échap</kbd> fermer
    </div>
  </div>
</template>

<style scoped>
.editor {
  position: absolute; z-index: 5; width: 320px; box-sizing: border-box; padding: 16px;
  display: flex; flex-direction: column; gap: 14px;
  background: var(--surface); color: var(--ink); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  cursor: auto;
}
.editor.sheet { position: static; width: auto; padding: 0; box-shadow: none; border-radius: 0; }
.editor.sheet input { height: 44px; font-size: 16px; }
.editor.sheet button.primary, .editor.sheet button.danger { height: 44px; }
.head { display: flex; align-items: center; justify-content: space-between; }
.title { font-weight: 700; font-size: 15px; }
.field { display: flex; flex-direction: column; gap: 6px; position: relative; }
label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
.muted { font-weight: 400; color: var(--muted); }
input {
  height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px;
  font: inherit; font-size: 15px; color: var(--ink); background: var(--surface); min-width: 0; flex: 1 1 auto;
}
input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
.link-row { display: flex; gap: 6px; align-items: center; }
.suggestions {
  border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: var(--surface);
  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.1);
}
.suggestions .caption {
  padding: 6px 12px; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
  color: var(--muted); background: var(--surface-2);
}
.suggestions [role='option'] { padding: 8px 12px; display: flex; flex-direction: column; gap: 2px; cursor: pointer; }
.suggestions [role='option'].on { background: var(--accent-soft); }
.suggestions .name { font-size: 14px; font-weight: 600; }
.suggestions .sub { font-size: 12px; color: var(--muted); }
.actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.keys { font-size: 12px; line-height: 1.5; color: var(--muted); border-top: 1px solid var(--line); padding-top: 10px; }
kbd { font-family: inherit; font-weight: 600; color: var(--ink-2); }
.icon {
  width: 36px; height: 36px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center;
  border: 0; background: transparent; border-radius: 6px; color: var(--muted); cursor: pointer;
}
.icon:hover { background: var(--surface-2); color: var(--ink); }
button.primary {
  white-space: nowrap; height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--accent); color: #fff;
  font: inherit; font-size: 14px; font-weight: 600; cursor: pointer;
}
button.danger { white-space: nowrap; height: 40px; padding: 0 4px; border: 0; background: transparent; color: var(--danger); font: inherit; font-size: 14px; cursor: pointer; }
</style>
