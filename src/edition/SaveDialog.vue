<script setup lang="ts">
// Récapitulatif avant « Enregistrer dans Immich », puis compte rendu : visages créés, échecs (gardés pour réessayer),
// rangs gardés. Rien d'autre n'est modifié, ni dans Immich ni dans le fichier.
import { computed, ref } from 'vue';
import { immichChanges, type EditFace } from '../state/session';
import { saveToImmich } from './flow';

const emit = defineEmits<{ close: [] }>();

const changes = immichChanges();
const busy = ref(false);
const done = ref<{ created: number; failed: number; rows: number }>();
const error = ref('');

const existing = computed(() => changes.faces.filter(f => f.person && 'id' in f.person));
const named = computed(() => changes.faces.filter(f => f.person && 'newName' in f.person));
const unnamed = computed(() => changes.faces.filter(f => !f.person));
const rowCount = computed(() => changes.moved);

function personName(face: EditFace): string {
    const person = face.person;
    return !person ? '' : 'id' in person ? person.name : person.newName;
}

function plural(count: number, one: string, many: string): string {
    return `${count} ${count > 1 ? many : one}`;
}

async function confirm() {
    busy.value = true;
    error.value = '';
    try {
        const result = await saveToImmich();
        const created = result.faces.filter(f => f.ok).length;
        done.value = { created, failed: result.faces.length - created, rows: result.rows };
    } catch (failure) {
        error.value = failure instanceof Error ? failure.message : String(failure);
    } finally {
        busy.value = false;
    }
}
</script>

<template>
  <div class="backdrop" @keydown.esc="!busy && emit('close')">
    <div class="dialog" role="alertdialog" aria-labelledby="enregistrer-titre">
      <template v-if="!done">
        <h2 id="enregistrer-titre">Enregistrer dans Immich</h2>
        <ul class="recap">
          <li v-if="changes.faces.length > 0">
            <strong>{{ plural(changes.faces.length, 'visage sera créé', 'visages seront créés') }} dans Immich</strong>
            <ul>
              <li v-for="face in existing" :key="face.id">n° {{ face.number }} rattaché à {{ personName(face) }}</li>
              <li v-for="face in named" :key="face.id">n° {{ face.number }} avec une nouvelle personne, « {{ personName(face) }} »</li>
              <li v-if="unnamed.length > 0">
                {{ plural(unnamed.length, 'visage', 'visages') }} avec une nouvelle personne sans nom
                (n° {{ unnamed.map(f => f.number).sort((a, b) => a - b).join(', ') }})
              </li>
            </ul>
          </li>
          <li v-if="rowCount > 0">
            <strong>Rangs corrigés&nbsp;: {{ plural(rowCount, 'visage', 'visages') }}</strong>, gardés par l’outil (Immich n’a pas de rang)
          </li>
        </ul>
        <p class="note">Les visages qu’Immich a déjà, leurs noms et le fichier de la photo ne sont pas modifiés.</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="buttons">
          <button type="button" :disabled="busy" @click="emit('close')">Annuler</button>
          <button type="button" class="primary" :disabled="busy" @click="confirm">{{ busy ? 'Enregistrement…' : 'Enregistrer' }}</button>
        </div>
      </template>
      <template v-else>
        <h2 id="enregistrer-titre">{{ done.failed === 0 ? 'Enregistré dans Immich' : 'Enregistré en partie' }}</h2>
        <ul class="recap">
          <li v-if="done.created > 0">{{ plural(done.created, 'visage créé', 'visages créés') }} dans Immich.</li>
          <li v-if="done.failed > 0" class="failed">
            {{ plural(done.failed, 'visage n’a pas pu être créé', 'visages n’ont pas pu être créés') }} : ils restent sur la
            photo, à enregistrer, avec la raison. Réessayez plus tard.
          </li>
          <li v-if="done.rows > 0">Rangs de la photo gardés.</li>
        </ul>
        <div class="buttons">
          <button type="button" class="primary" @click="emit('close')">Fermer</button>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center; justify-content: center; z-index: 20; padding: 16px; }
.dialog { background: var(--surface); border-radius: 12px; padding: 24px; width: 100%; max-width: 520px; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3); }
h2 { margin: 0; font-size: 20px; }
.recap { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; font-size: 14px; line-height: 1.5; }
.recap ul { margin: 4px 0 0; padding-left: 18px; color: var(--ink-2); }
.failed { color: var(--danger, #b3261e); }
.note { margin: 0; font-size: 13px; color: var(--muted); }
.error { margin: 0; font-size: 13px; color: var(--danger, #b3261e); }
.buttons { display: flex; justify-content: flex-end; gap: 10px; }
.buttons button { height: 44px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); font: inherit; font-size: 14px; cursor: pointer; }
.buttons .primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.buttons button:disabled { opacity: 0.6; cursor: default; }
</style>
