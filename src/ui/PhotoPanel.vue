<script setup lang="ts">
// Panneau de droite : titre, date et lieu de la photo, puis la liste des visages (recherche, filtre « sans nom »).
// En consultation (`readOnly`) : titre, date et lieu affichés sans champ de saisie, pas de détection
import { computed, ref } from 'vue';
import { changed, dateValue, photoFaces, session } from '../state/session';
import { formatDateLong } from '../domain/date';
import { normalize } from '../domain/names';
import { DETECTION_NOTICE, online } from '../online';

defineProps<{ selectedId?: number; detecting?: boolean; readOnly?: boolean }>();
const emit = defineEmits<{ pick: [id: number]; hover: [id: number | undefined]; detect: [] }>();

const search = ref('');
const onlyUnnamed = ref(false);

const sorted = computed(() => [...photoFaces()].sort((a, b) => a.number - b.number));
const unnamedCount = computed(() => photoFaces().filter(f => !f.name).length);

const listed = computed(() => {
    const q = normalize(search.value);
    return sorted.value.filter(face => {
        if (onlyUnnamed.value && face.name) {
            return false;
        }
        if (!q) {
            return true;
        }
        return String(face.number) === q || normalize(face.name).includes(q);
    });
});

/** Consultation : la date en toutes lettres, le lieu en une ligne */
const shownDate = computed(() => {
    const value = dateValue();
    return value.ok && value.xmp ? formatDateLong(value.xmp) : '';
});
const shownPlace = computed(() => [session.location.sublocation, session.location.city, session.location.country].filter(Boolean).join(', '));

const dateError = computed(() => {
    const value = dateValue();
    return value.ok ? '' : value.message;
});
</script>

<template>
  <aside class="panel">
    <section v-if="readOnly || session.immich" class="photo">
      <h2>La photo</h2>
      <p v-if="session.immich" class="legend">
        <span class="key immich" aria-hidden="true" />Visage d’Immich
        <span class="key pending" aria-hidden="true" />Ajouté, à enregistrer
        <span class="key file" aria-hidden="true" />Venu du fichier, absent d’Immich
      </p>
      <dl class="facts">
        <template v-if="session.title"><dt>Titre</dt><dd>{{ session.title }}</dd></template>
        <template v-if="shownDate"><dt>Date du cliché</dt><dd>{{ shownDate }}</dd></template>
        <template v-if="shownPlace"><dt>Lieu</dt><dd>{{ shownPlace }}</dd></template>
      </dl>
    </section>
    <section v-else class="photo">
      <h2>La photo</h2>
      <div class="field">
        <label for="titre">Titre</label>
        <input id="titre" v-model="session.title" type="text" @input="changed">
      </div>
      <div class="field">
        <label for="date">Date du cliché</label>
        <input
          id="date" v-model="session.dateInput" type="text" inputmode="numeric" :aria-invalid="!!dateError"
          aria-describedby="date-aide" @input="changed"
        >
        <span id="date-aide" class="help" :class="{ error: dateError }">
          {{ dateError || 'Jour, mois ou année : 12/06/1987, 06/1987 ou 1987' }}
        </span>
      </div>
      <div class="field">
        <label for="lieu">Lieu précis</label>
        <input id="lieu" v-model="session.location.sublocation" type="text" @input="changed">
      </div>
      <div class="pair">
        <div class="field">
          <label for="ville">Ville</label>
          <input id="ville" v-model="session.location.city" type="text" @input="changed">
        </div>
        <div class="field small">
          <label for="pays">Pays</label>
          <input id="pays" v-model="session.location.country" type="text" @input="changed">
        </div>
      </div>
    </section>

    <section class="faces">
      <div class="faces-head">
        <h2>Visages · {{ photoFaces().length }}</h2>
        <span v-if="unnamedCount > 0" class="count">{{ unnamedCount }} sans nom</span>
      </div>
      <label for="cherche" class="hidden">Rechercher un nom ou un numéro</label>
      <input id="cherche" v-model="search" type="search" placeholder="Rechercher un nom ou un numéro">
      <div class="filter" role="group" aria-label="Filtre">
        <button type="button" :aria-pressed="!onlyUnnamed" @click="onlyUnnamed = false">Tous · {{ photoFaces().length }}</button>
        <button type="button" :aria-pressed="onlyUnnamed" @click="onlyUnnamed = true">Sans nom · {{ unnamedCount }}</button>
      </div>
      <ul class="list">
        <li v-for="face in listed" :key="face.id">
          <button
            type="button" :class="{ on: face.id === selectedId }" @click="emit('pick', face.id)"
            @pointerenter="emit('hover', face.id)" @pointerleave="emit('hover', undefined)"
            @focus="emit('hover', face.id)" @blur="emit('hover', undefined)"
          >
            <span class="badge">{{ face.number }}</span>
            <span class="name" :class="{ unnamed: !face.name }">{{ face.name || 'Sans nom' }}</span>
            <svg v-if="face.link" role="img" aria-label="Avec lien" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="link"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>
          </button>
        </li>
        <li v-if="photoFaces().length === 0 && readOnly" class="empty">Aucun visage.</li>
        <li v-else-if="photoFaces().length === 0" class="empty">
          <p>Aucun visage. Cliquez sur un visage de la photo pour l’ajouter, ou laissez l’outil les chercher.</p>
          <button v-if="!detecting" type="button" class="detect" :title="online ? DETECTION_NOTICE : undefined" @click="emit('detect')">
            Détecter les visages
          </button>
          <p v-if="online && !detecting" class="online-note">{{ DETECTION_NOTICE }}</p>
        </li>
        <li v-else-if="listed.length === 0" class="empty">Aucun visage ne correspond.</li>
      </ul>
    </section>
  </aside>
</template>

<style scoped>
.panel {
  box-sizing: border-box; height: 100%; overflow-y: auto; background: var(--surface); border-left: 1px solid var(--line);
  padding: 24px; display: flex; flex-direction: column; gap: 28px;
}
section { display: flex; flex-direction: column; gap: 12px; }
h2 { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--muted); }
.facts { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 14px; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; color: var(--ink); overflow-wrap: anywhere; }
.legend { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: 12px; color: var(--muted); }
.key { display: inline-block; width: 14px; height: 10px; border: 2px solid; border-radius: 2px; margin-left: 4px; }
.key.immich { border-color: var(--accent); }
.key.pending { border-style: dashed; border-color: #f2c94c; }
.key.file { border-style: dashed; border-color: #b39ddb; }
.field { display: flex; flex-direction: column; gap: 6px; flex: 3 1 0; min-width: 0; }
.field.small { flex: 2 1 0; }
.pair { display: flex; gap: 10px; }
label { font-size: 13px; font-weight: 600; color: var(--ink-2); }
input {
  height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); background: var(--surface); min-width: 0;
}
input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
input[aria-invalid='true'] { border-color: var(--danger); }
.help { font-size: 12px; color: var(--muted); }
.help.error { color: var(--danger); }
.faces-head { display: flex; align-items: baseline; justify-content: space-between; }
.count { font-size: 13px; color: var(--unnamed-ink); }
.hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.filter { display: flex; gap: 4px; background: var(--surface-2); border-radius: 8px; padding: 3px; }
.filter button {
  flex: 1 1 0; height: 36px; border: 0; border-radius: 6px; background: transparent; font: inherit; font-size: 13px;
  color: var(--ink-2); cursor: pointer;
}
.filter button[aria-pressed='true'] { background: var(--surface); font-weight: 600; color: var(--ink); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
.list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.list button {
  display: flex; align-items: center; gap: 12px; min-height: 44px; width: 100%; padding: 0 10px; border: 0;
  border-radius: 8px; background: transparent; text-align: left; font: inherit; cursor: pointer; color: var(--ink);
}
.list button:hover { background: var(--surface-2); }
.list button.on { background: var(--selected-soft); box-shadow: inset 3px 0 0 var(--selected); }
.badge {
  flex: 0 0 auto; min-width: 26px; height: 26px; padding: 0 4px; box-sizing: border-box; border-radius: 13px;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; background: var(--surface-2);
}
.name { flex: 1 1 auto; font-size: 14px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name.unnamed { color: var(--unnamed-ink); font-style: italic; }
.link { color: var(--accent); flex: 0 0 auto; }
.empty { font-size: 14px; color: var(--muted); padding: 8px 10px; }
.empty p { margin: 0 0 12px; line-height: 1.5; }
.detect {
  height: 40px; padding: 0 14px; border: 1px solid var(--accent); background: var(--accent); border-radius: 8px;
  font: inherit; font-size: 14px; font-weight: 600; color: #fff; cursor: pointer;
}
.detect:hover { background: var(--accent-strong); }
.empty .online-note { margin: 8px 0 0; font-size: 12px; line-height: 1.4; }
</style>
