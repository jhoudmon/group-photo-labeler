<script setup lang="ts">
// Assemblage : accueil ou visionneuse, confirmation avant d'abandonner des modifications, messages
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { openPhoto, session, type OpenedFile } from './state/session';
import { droppedFile, pickFile } from './io/files';
import HomeScreen from './ui/HomeScreen.vue';
import ViewerScreen from './ui/ViewerScreen.vue';
import { dismiss, notices, notify } from './ui/notices';
import { preloadDetector } from './state/autoFrame';

const confirming = ref<OpenedFile | 'pick'>();

async function load(file: OpenedFile) {
    try {
        await openPhoto(file);
        preloadDetector();
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
    }
}

/** Ouvrir une photo, après confirmation si des modifications ne sont pas enregistrées */
async function request(file?: OpenedFile) {
    if (session.dirty) {
        confirming.value = file ?? 'pick';
        return;
    }
    await proceed(file);
}

async function proceed(file?: OpenedFile) {
    confirming.value = undefined;
    try {
        const chosen = file ?? (await pickFile());
        if (chosen) {
            await load(chosen);
        }
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
    }
}

function onBeforeUnload(event: BeforeUnloadEvent) {
    if (session.dirty) {
        event.preventDefault();
    }
}

/** Une photo déposée sur la visionneuse l'ouvre aussi */
async function onWindowDrop(event: DragEvent) {
    if (!session.file || !event.dataTransfer) {
        return;
    }
    event.preventDefault();
    const file = await droppedFile(event.dataTransfer);
    if (file) {
        await request(file);
    }
}

function onWindowDragOver(event: DragEvent) {
    if (session.file) {
        event.preventDefault();
    }
}

onMounted(() => {
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('drop', onWindowDrop);
    window.addEventListener('dragover', onWindowDragOver);
});
onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload);
    window.removeEventListener('drop', onWindowDrop);
    window.removeEventListener('dragover', onWindowDragOver);
});
</script>

<template>
  <ViewerScreen v-if="session.file" :key="session.url" @open="request()" />
  <HomeScreen v-else @choose="request()" @dropped="request" />

  <div v-if="confirming" class="backdrop" @keydown.esc="confirming = undefined">
    <div class="dialog" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text">
      <h2 id="confirm-title">Modifications non enregistrées</h2>
      <p id="confirm-text">Les modifications de cette photo seront perdues si vous en ouvrez une autre.</p>
      <div class="buttons">
        <button type="button" @click="confirming = undefined">Annuler</button>
        <button type="button" class="danger" @click="proceed(confirming === 'pick' ? undefined : confirming)">Abandonner les modifications</button>
      </div>
    </div>
  </div>

  <div class="notices" aria-live="polite">
    <div v-for="n in notices" :key="n.id" class="notice" :class="n.kind" role="status">
      <span>{{ n.text }}</span>
      <button type="button" aria-label="Fermer" @click="dismiss(n.id)">×</button>
    </div>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center; justify-content: center; z-index: 20; padding: 16px; }
.dialog { background: var(--surface); border-radius: 12px; padding: 24px; max-width: 420px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3); }
h2 { margin: 0; font-size: 18px; }
p { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink-2); }
.buttons { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
.buttons button { height: 44px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); font: inherit; font-size: 14px; cursor: pointer; }
.buttons button.danger { border-color: var(--danger); background: var(--danger); color: #fff; font-weight: 600; }
.notices { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; z-index: 30; max-width: calc(100vw - 32px); }
.notice { display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 16px; border-radius: 10px; background: var(--ink); color: #fff; font-size: 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3); }
.notice.error { background: var(--danger); }
.notice button { width: 32px; height: 32px; border: 0; background: transparent; color: inherit; font-size: 20px; cursor: pointer; border-radius: 6px; }
</style>
