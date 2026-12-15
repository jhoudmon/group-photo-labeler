<script setup lang="ts">
// Visage d'une photo d'Immich ouverte dans l'outil. Visage d'Immich : verrouillé (nom d'Immich, rang, nom du fichier en
// indice, lien pour le nommer ou le corriger dans Immich). Visage ajouté : la personne à laquelle le rattacher, cherchée
// dans les personnes d'Immich (recherche préremplie par le nom du fichier), une nouvelle personne avec ce nom, ou une
// nouvelle personne sans nom ; rien n'est écrit avant « Enregistrer dans Immich ».
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { choosePerson, session, type EditFace } from '../state/session';
import { online } from '../online';
import { edition } from './flow';
import type { PersonFound } from './api';

const props = defineProps<{ face: EditFace; sheet?: boolean }>();
const emit = defineEmits<{ close: []; remove: [] }>();

const query = ref('');
const found = ref<PersonFound[]>([]);
const thumbnails = ref<Record<string, string>>({});
const searching = ref(false);
const searchError = ref('');
let timer = 0;
let searchId = 0;

const immichLink = computed(() =>
    online?.immich && session.immich ? `${online.immich}/photos/${encodeURIComponent(session.immich.photo)}` : '');

const choice = computed(() => {
    const person = props.face.person;
    if (!person) {
        return 'Nouvelle personne sans nom';
    }
    return 'id' in person ? person.name : `Nouvelle personne « ${person.newName} »`;
});

function reset() {
    const person = props.face.person;
    query.value = (person && ('id' in person ? person.name : person.newName)) || props.face.fileName || '';
    found.value = [];
    searchError.value = '';
    if (!props.face.locked && query.value.trim()) {
        search();
    }
}

watch(() => props.face.id, reset);
onMounted(reset);
onBeforeUnmount(() => {
    window.clearTimeout(timer);
    Object.values(thumbnails.value).forEach(url => URL.revokeObjectURL(url));
});

function onInput() {
    window.clearTimeout(timer);
    timer = window.setTimeout(search, 300);
}

async function search() {
    const current = ++searchId;
    const text = query.value.trim();
    if (text.length < 2 || !edition) {
        found.value = [];
        return;
    }
    searching.value = true;
    searchError.value = '';
    try {
        const people = await edition.people(text);
        if (current !== searchId) {
            return;
        }
        found.value = people;
        for (const person of people) {
            if (!thumbnails.value[person.id]) {
                edition.personThumbnail(person.id)
                    .then(blob => (thumbnails.value = { ...thumbnails.value, [person.id]: URL.createObjectURL(blob) }))
                    .catch(() => undefined);
            }
        }
    } catch (error) {
        if (current === searchId) {
            searchError.value = error instanceof Error ? error.message : String(error);
        }
    } finally {
        if (current === searchId) {
            searching.value = false;
        }
    }
}

function pick(person: PersonFound) {
    choosePerson(props.face, { id: person.id, name: person.name });
}

function pickNew() {
    const name = query.value.trim();
    choosePerson(props.face, name ? { newName: name } : undefined);
}

function pickUnnamed() {
    choosePerson(props.face, undefined);
}

function chosen(person: PersonFound): boolean {
    return !!props.face.person && 'id' in props.face.person && props.face.person.id === person.id;
}
</script>

<template>
  <div class="editor" :class="{ sheet }" role="dialog" :aria-label="`Visage ${face.number}`" @pointerdown.stop @wheel.stop @dblclick.stop>
    <div class="head">
      <span class="title">Visage {{ face.number }}<span v-if="!face.locked" class="pending"> · à enregistrer</span></span>
      <button class="icon" type="button" aria-label="Fermer" @click="emit('close')">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>

    <template v-if="face.locked">
      <div class="who">
        <span class="name" :class="{ unnamed: !face.name }">{{ face.name || 'Sans nom' }}</span>
        <span v-if="face.row" class="row">Rang {{ face.row }}</span>
      </div>
      <p v-if="face.fileName" class="hint">Dans le fichier&nbsp;: <strong>{{ face.fileName }}</strong></p>
      <p class="note">Visage d’Immich&nbsp;: son cadre et son nom ne se changent pas ici. Son rang se corrige par « Rangs… ».</p>
      <a v-if="immichLink" class="immich" :href="immichLink" target="_blank" rel="noopener noreferrer">
        Nommer ou corriger dans Immich
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
      </a>
    </template>

    <template v-else>
      <p v-if="face.fileName" class="hint">Dans le fichier&nbsp;: <strong>{{ face.fileName }}</strong></p>
      <p v-if="face.error" class="failure" role="alert">Non enregistré&nbsp;: {{ face.error }}</p>
      <div class="field">
        <label :for="`personne-${face.id}`">Personne dans Immich</label>
        <input
          :id="`personne-${face.id}`" v-model="query" type="search" autocomplete="off" placeholder="Nom, prénom…"
          @input="onInput" @keydown.enter.prevent="search" @keydown.esc.prevent="emit('close')"
        >
      </div>
      <p class="current">Rattaché à&nbsp;: <strong>{{ choice }}</strong></p>
      <ul class="people" aria-label="Personnes d’Immich">
        <li v-for="person in found" :key="person.id">
          <button type="button" :class="{ on: chosen(person) }" :aria-pressed="chosen(person)" @click="pick(person)">
            <img v-if="thumbnails[person.id]" :src="thumbnails[person.id]" alt="">
            <span v-else class="placeholder" aria-hidden="true" />
            <span class="person-name">{{ person.name }}</span>
          </button>
        </li>
        <li v-if="searching" class="status">Recherche…</li>
        <li v-else-if="searchError" class="status error">{{ searchError }}</li>
        <li v-else-if="query.trim().length >= 2 && found.length === 0" class="status">Aucune personne de ce nom dans Immich.</li>
      </ul>
      <div class="new">
        <button v-if="query.trim()" type="button" @click="pickNew">Nouvelle personne « {{ query.trim() }} »</button>
        <button type="button" @click="pickUnnamed">Nouvelle personne sans nom</button>
      </div>
      <div class="actions">
        <button type="button" class="danger" @click="emit('remove')">Retirer ce visage</button>
        <button type="button" class="primary" @click="emit('close')">Fermer</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.editor {
  position: absolute; z-index: 5; width: 320px; box-sizing: border-box; padding: 16px;
  display: flex; flex-direction: column; gap: 12px; max-height: calc(100% - 16px); overflow-y: auto;
  background: var(--surface); color: var(--ink); border-radius: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  cursor: auto;
}
.editor.sheet { position: static; width: auto; max-height: none; padding: 0; box-shadow: none; border-radius: 0; }
.head { display: flex; align-items: center; justify-content: space-between; }
.title { font-weight: 700; font-size: 15px; }
.pending { font-weight: 600; color: var(--unnamed-ink); }
.who { display: flex; flex-direction: column; gap: 2px; }
.name { font-size: 16px; font-weight: 700; }
.name.unnamed { color: var(--unnamed-ink); font-style: italic; font-weight: 600; }
.row { font-size: 13px; color: var(--muted); }
p { margin: 0; font-size: 13px; line-height: 1.5; color: var(--ink-2); }
.note { color: var(--muted); }
.hint { padding: 6px 10px; border-radius: 8px; background: var(--surface-2); }
.failure { padding: 6px 10px; border-radius: 8px; background: var(--danger-soft, #fdecea); color: var(--danger, #b3261e); }
.immich { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; color: var(--accent-strong); }
.field { display: flex; flex-direction: column; gap: 6px; }
label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
input {
  height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px;
  font: inherit; font-size: 15px; color: var(--ink); background: var(--surface);
}
input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
.current { font-size: 13px; }
.people { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; max-height: 220px; overflow-y: auto; }
.people button {
  width: 100%; min-height: 44px; display: flex; align-items: center; gap: 10px; padding: 4px 8px; border: 0; border-radius: 8px;
  background: transparent; text-align: left; font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.people button:hover { background: var(--surface-2); }
.people button.on { background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); font-weight: 600; }
.people img, .placeholder { flex: 0 0 auto; width: 36px; height: 36px; border-radius: 50%; object-fit: cover; background: var(--stage); }
.status { padding: 6px 8px; font-size: 13px; color: var(--muted); }
.status.error { color: var(--danger, #b3261e); }
.new { display: flex; flex-direction: column; gap: 6px; }
.new button {
  min-height: 40px; padding: 0 12px; border: 1px dashed var(--line-strong); border-radius: 8px; background: var(--surface);
  text-align: left; font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.new button:hover { background: var(--surface-2); }
.actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.icon {
  width: 36px; height: 36px; flex: 0 0 auto; display: inline-flex; align-items: center; justify-content: center;
  border: 0; background: transparent; border-radius: 6px; color: var(--muted); cursor: pointer;
}
button.primary {
  white-space: nowrap; height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: var(--accent); color: #fff;
  font: inherit; font-size: 14px; font-weight: 600; cursor: pointer;
}
button.danger { white-space: nowrap; height: 40px; padding: 0 4px; border: 0; background: transparent; color: var(--danger); font: inherit; font-size: 14px; cursor: pointer; }
</style>
