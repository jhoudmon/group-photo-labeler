<script setup lang="ts">
// Relecture d'une suggestion : la personne d'Immich à laquelle rattacher le visage, cherchée dans les personnes (recherche
// préremplie par le nom proposé, librement modifiable : nom de naissance, autres prénoms), ou une nouvelle personne avec
// le nom tapé. Le nom proposé ne remplace jamais celui d'une personne existante.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { edition } from '../../edition/flow';
import type { PersonFound } from '../../edition/api';

export type Chosen = { id: string; name: string } | { newName: string };

const props = defineProps<{ initial: string; modelValue?: Chosen }>();
const emit = defineEmits<{ 'update:modelValue': [value: Chosen | undefined] }>();

const query = ref(props.initial);
const found = ref<PersonFound[]>([]);
const thumbnails = ref<Record<string, string>>({});
const searching = ref(false);
const error = ref('');
let timer = 0;
let searchId = 0;

onMounted(search);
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
    error.value = '';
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
    } catch (e) {
        if (current === searchId) {
            error.value = e instanceof Error ? e.message : String(e);
        }
    } finally {
        if (current === searchId) {
            searching.value = false;
        }
    }
}

const isChosen = (person: PersonFound) => !!props.modelValue && 'id' in props.modelValue && props.modelValue.id === person.id;
const newChosen = () => !!props.modelValue && 'newName' in props.modelValue && props.modelValue.newName === query.value.trim();
</script>

<template>
  <div class="picker">
    <label class="search">
      <span>Personne d’Immich</span>
      <input v-model="query" type="search" autocomplete="off" placeholder="Nom de naissance, prénoms…" @input="onInput">
    </label>
    <p v-if="error" class="error">{{ error }}</p>
    <ul v-if="found.length > 0" class="people">
      <li v-for="person in found" :key="person.id">
        <button type="button" :class="{ chosen: isChosen(person) }" :aria-pressed="isChosen(person)" @click="emit('update:modelValue', { id: person.id, name: person.name })">
          <img v-if="thumbnails[person.id]" :src="thumbnails[person.id]" alt="">
          <span v-else class="placeholder" aria-hidden="true" />
          <span class="name">{{ person.name }}</span>
          <span class="common">{{ person.common }} mot{{ person.common > 1 ? 's' : '' }} en commun</span>
        </button>
      </li>
    </ul>
    <p v-else-if="!searching && query.trim().length >= 2" class="none">Aucune personne d’Immich n’a ces mots dans son nom.</p>
    <button
      v-if="query.trim()" type="button" class="new" :class="{ chosen: newChosen() }" :aria-pressed="newChosen()"
      @click="emit('update:modelValue', { newName: query.trim() })"
    >
      Créer la personne « {{ query.trim() }} » dans Immich
    </button>
  </div>
</template>

<style scoped>
.picker { display: flex; flex-direction: column; gap: 8px; }
.search { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
.search input { font: inherit; font-size: 14px; font-weight: 400; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 8px; }
.people { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow-y: auto; }
.people button, .new {
  width: 100%; display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 1px solid var(--line); border-radius: 8px;
  background: var(--surface); font: inherit; font-size: 14px; text-align: left; cursor: pointer; color: var(--ink);
}
.people button:hover, .new:hover { background: var(--surface-2); }
.chosen { border-color: var(--accent) !important; box-shadow: 0 0 0 1px var(--accent); background: var(--accent-soft) !important; }
img, .placeholder { width: 32px; height: 32px; border-radius: 16px; object-fit: cover; flex: 0 0 auto; background: var(--surface-2); }
.name { flex: 1 1 auto; font-weight: 600; overflow-wrap: anywhere; }
.common { font-size: 12px; color: var(--muted); white-space: nowrap; }
.none, .error { margin: 0; font-size: 13px; color: var(--muted); }
.error { color: var(--danger); }
.new { font-size: 13px; }
</style>
