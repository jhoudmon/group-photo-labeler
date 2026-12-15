<script setup lang="ts">
// « Ouvrir depuis Immich » : on colle le lien d'une photo, d'un album ou d'un partage, copié dans Immich
import { nextTick, onMounted, ref } from 'vue';
import { EditionError } from './api';
import { openLink } from './flow';

const emit = defineEmits<{ close: []; opened: [] }>();

const link = ref('');
const error = ref<{ title: string; text?: string }>();
const busy = ref(false);
const input = ref<HTMLInputElement>();

const MESSAGES: Partial<Record<EditionError['code'], { title: string; text?: string }>> = {
    'pas-un-lien': {
        title: 'Ce n’est pas un lien de vos photos.',
        text: 'Copiez dans Immich l’adresse d’une photo ou d’un album, ou un lien de partage.',
    },
    introuvable: { title: 'Cette photo ou cet album est introuvable dans Immich, ou ne vous appartient pas.' },
    'mot-de-passe': {
        title: 'Ce partage est protégé par un mot de passe.',
        text: 'Collez plutôt le lien de l’album, ou passez par « Lien de consultation… ».',
    },
    'lien-expire': { title: 'Ce lien de partage n’est plus valable.' },
    'trop-de-photos': { title: 'Cet album compte plus de 2 000 photos.' },
};

async function submit() {
    if (!link.value.trim() || busy.value) {
        return;
    }
    busy.value = true;
    error.value = undefined;
    try {
        await openLink(link.value.trim());
        emit('opened');
    } catch (failure) {
        const code = failure instanceof EditionError ? failure.code : undefined;
        error.value = (code && MESSAGES[code]) || { title: failure instanceof Error ? failure.message : String(failure) };
        await nextTick();
        input.value?.focus();
    } finally {
        busy.value = false;
    }
}

onMounted(() => input.value?.focus());
</script>

<template>
  <div class="backdrop" @click.self="emit('close')" @keydown.esc="emit('close')">
    <div class="dialog" role="dialog" aria-labelledby="ouvrir-titre">
      <div class="head">
        <h2 id="ouvrir-titre">Ouvrir depuis Immich</h2>
        <button type="button" class="icon" aria-label="Fermer" @click="emit('close')">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <p>
        Collez le lien d’une photo, d’un album ou d’un partage, copié dans Immich. Les visages qu’Immich a déjà restent
        tels quels ; ceux que vous ajoutez y seront créés.
      </p>
      <form @submit.prevent="submit">
        <label for="lien-immich">Lien d’Immich</label>
        <input
          id="lien-immich" ref="input" v-model="link" type="url" inputmode="url" autocomplete="off"
          placeholder="https://…/albums/… ou …/photos/…" :aria-invalid="!!error" aria-describedby="ouvrir-erreur"
        >
        <div v-if="error" id="ouvrir-erreur" class="error" role="alert">
          <strong>{{ error.title }}</strong>
          <span v-if="error.text">{{ error.text }}</span>
        </div>
        <div class="buttons">
          <button type="button" @click="emit('close')">Annuler</button>
          <button type="submit" class="primary" :disabled="!link.trim() || busy">{{ busy ? 'Ouverture…' : 'Ouvrir' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center; justify-content: center; z-index: 20; padding: 16px; }
.dialog { background: var(--surface); border-radius: 12px; padding: 24px; width: 100%; max-width: 560px; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3); }
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { margin: 0; font-size: 20px; }
.icon { width: 40px; height: 40px; border: 0; background: transparent; border-radius: 8px; cursor: pointer; color: var(--ink); display: flex; align-items: center; justify-content: center; }
p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ink-2); }
form { display: flex; flex-direction: column; gap: 8px; }
label { font-size: 13px; font-weight: 600; }
input { height: 44px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px; font: inherit; font-size: 14px; }
.error { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; background: var(--danger-soft, #fdecea); color: var(--danger, #b3261e); font-size: 13px; line-height: 1.5; }
.error span { color: var(--ink-2); }
.buttons { margin-top: 6px; display: flex; justify-content: flex-end; gap: 10px; }
.buttons button { height: 44px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); font: inherit; font-size: 14px; cursor: pointer; }
.buttons .primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.buttons .primary:disabled { opacity: 0.6; cursor: default; }
</style>
