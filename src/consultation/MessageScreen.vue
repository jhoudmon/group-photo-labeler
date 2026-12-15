<script setup lang="ts">
// Consultation : écrans d'attente, de mot de passe et de refus (lien plus valable, photos retirées par la personne qui
// partage, photos momentanément indisponibles), sans détail technique ni mention du serveur de photos
import { nextTick, onMounted, ref } from 'vue';

export type MessageKind = 'loading' | 'password' | 'expired' | 'withdrawn' | 'unavailable';

const props = defineProps<{ kind: MessageKind; progress?: string; passwordError?: string; busy?: boolean }>();
const emit = defineEmits<{ password: [password: string]; retry: [] }>();

const password = ref('');
const input = ref<HTMLInputElement>();

onMounted(async () => {
    if (props.kind === 'password') {
        await nextTick();
        input.value?.focus();
    }
});

function submit() {
    if (password.value && !props.busy) {
        emit('password', password.value);
    }
}
</script>

<template>
  <div class="screen">
    <header>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
      <span class="app">Photos de groupe</span>
    </header>
    <main>
      <template v-if="kind === 'loading'">
        <span class="spinner" aria-hidden="true" />
        <h1>Chargement des photos…</h1>
        <p v-if="progress" role="status">{{ progress }}</p>
      </template>

      <form v-else-if="kind === 'password'" @submit.prevent="submit">
        <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        <h1>Ces photos sont protégées</h1>
        <p>Tapez le mot de passe que vous a donné la personne qui vous a envoyé ce lien.</p>
        <label for="mot-de-passe">Mot de passe</label>
        <input
          id="mot-de-passe" ref="input" v-model="password" type="password" autocomplete="off"
          :aria-invalid="!!passwordError" :aria-describedby="passwordError ? 'erreur' : undefined"
        >
        <span v-if="passwordError" id="erreur" class="error" role="alert">{{ passwordError }}</span>
        <button type="submit" class="primary" :disabled="busy || !password">{{ busy ? 'Vérification…' : 'Voir les photos' }}</button>
      </form>

      <template v-else-if="kind === 'expired'">
        <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="muted"><path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1" /><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1" /><path d="M4 4l16 16" /></svg>
        <h1>Ce lien n’est plus valable</h1>
        <p>Demandez un nouveau lien à la personne qui vous l’a envoyé.</p>
      </template>

      <template v-else-if="kind === 'withdrawn'">
        <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="muted"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M4 4l16 16" /></svg>
        <h1>Ces photos ne sont plus disponibles</h1>
        <p>Prévenez la personne qui vous a envoyé le lien.</p>
      </template>

      <template v-else>
        <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="muted"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
        <h1>Les photos ne sont pas disponibles pour le moment</h1>
        <p>Réessayez plus tard.</p>
        <button type="button" class="secondary" @click="emit('retry')">Réessayer</button>
      </template>
    </main>
  </div>
</template>

<style scoped>
.screen { min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; background: var(--ground); }
header {
  min-height: 56px; box-sizing: border-box; padding: 8px 20px; display: flex; align-items: center; gap: 10px;
  background: var(--surface); border-bottom: 1px solid var(--line);
}
.app { font-weight: 700; font-size: 15px; }
.logo { color: var(--accent); }
.muted { color: var(--muted); }
main, form { width: 100%; max-width: 460px; box-sizing: border-box; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
main { padding: 56px 20px; }
form { gap: 14px; }
h1 { margin: 0; font-size: 24px; line-height: 1.25; }
p { margin: 0; font-size: 15px; line-height: 1.55; color: var(--ink-2); }
label { font-size: 14px; font-weight: 600; color: var(--ink-2); margin-top: 4px; }
input {
  height: 48px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px;
  font: inherit; font-size: 16px; color: var(--ink); background: var(--surface);
}
input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
input[aria-invalid='true'] { border-color: var(--danger); }
.error { font-size: 14px; color: var(--danger); }
.primary, .secondary { height: 48px; border-radius: 10px; font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
.primary { border: 0; background: var(--accent); color: #fff; }
.primary:hover:not(:disabled) { background: var(--accent-strong); }
.primary:disabled { opacity: 0.6; cursor: default; }
.secondary { border: 1px solid var(--accent); background: var(--surface); color: var(--accent); }
.spinner {
  width: 32px; height: 32px; border-radius: 50%; border: 3px solid var(--accent-soft); border-top-color: var(--accent);
  animation: spin 0.9s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
