<script setup lang="ts">
// Téléphone : menu ⋮ de la visionneuse, en panneau du bas (les actions de la barre de l'ordinateur, sauf Renuméroter,
// travail d'ordinateur) ; en consultation (`readOnly`), la photo et les visages, et les exports seulement
import { onBeforeUnmount, onMounted } from 'vue';

export type PhoneAction = 'panel' | 'open' | 'detect' | 'merge' | 'numbered' | 'captioned' | 'save' | 'copy' | 'signal';

/** Adresse de déconnexion (version en ligne seulement) : dernière ligne du menu */
defineProps<{ canReplace: boolean; signOut?: string; readOnly?: boolean; immich?: boolean; suggest?: boolean }>();
const emit = defineEmits<{ action: [action: PhoneAction]; close: [] }>();

function choose(action: PhoneAction) {
    emit('close');
    emit('action', action);
}

function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        emit('close');
    }
}
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="backdrop" @click.self="emit('close')">
    <nav class="menu" aria-label="Menu de la photo">
      <span class="grip" aria-hidden="true" />
      <button type="button" @click="choose('panel')">La photo et les visages</button>
      <template v-if="immich">
        <span class="group">Visages</span>
        <button type="button" @click="choose('detect')">Détecter les visages</button>
      </template>
      <template v-else-if="!readOnly">
        <span class="group">Visages</span>
        <button type="button" @click="choose('detect')">Détecter les visages</button>
        <button type="button" @click="choose('merge')">Ajouter les visages d’une autre photo…</button>
      </template>
      <template v-if="suggest">
        <span class="group">Proposer</span>
        <button type="button" @click="choose('signal')">Signaler un visage oublié</button>
      </template>
      <span class="group">Exporter</span>
      <button type="button" @click="choose('numbered')">Photo numérotée</button>
      <button type="button" @click="choose('captioned')">Photo légendée</button>
      <template v-if="immich">
        <span class="group">Immich</span>
        <button type="button" @click="choose('save')">Enregistrer dans Immich</button>
      </template>
      <template v-else-if="!readOnly">
        <span class="group">Fichier</span>
        <button type="button" @click="choose('open')">Ouvrir une autre photo…</button>
        <button v-if="canReplace" type="button" @click="choose('save')">Enregistrer</button>
        <button type="button" @click="choose('copy')">Enregistrer une copie</button>
      </template>
      <a v-if="signOut" class="sign-out" :href="signOut">Se déconnecter</a>
    </nav>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; z-index: 30; background: rgba(0, 0, 0, 0.4); display: flex; align-items: flex-end; }
.menu {
  width: 100%; max-height: 90%; overflow-y: auto; box-sizing: border-box; background: var(--surface);
  border-radius: 16px 16px 0 0; padding: 10px 12px calc(16px + env(safe-area-inset-bottom));
  display: flex; flex-direction: column;
}
.grip { align-self: center; width: 40px; height: 4px; border-radius: 2px; background: var(--line-strong); margin-bottom: 6px; }
.group {
  padding: 12px 12px 4px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted);
}
button {
  min-height: 48px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; text-align: left;
  font: inherit; font-size: 16px; color: var(--ink); cursor: pointer;
}
button:hover, button:focus-visible, .sign-out:hover, .sign-out:focus-visible { background: var(--surface-2); }
.sign-out {
  margin-top: 8px; border-top: 1px solid var(--line); min-height: 48px; padding: 0 12px; display: flex; align-items: center;
  font-size: 16px; color: var(--muted); text-decoration: none;
}
</style>
