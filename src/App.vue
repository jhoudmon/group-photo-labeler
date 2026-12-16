<script setup lang="ts">
// Assemblage : accueil, planche d'un album d'Immich ou visionneuse, confirmation avant d'abandonner des modifications,
// messages
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { closePhoto, openPhoto, session, type OpenedFile } from './state/session';
import BoardScreen from './edition/BoardScreen.vue';
import OpenDialog from './edition/OpenDialog.vue';
import { closeBoard, flow, openFromImmich, openLink, type BoardPhoto } from './edition/flow';
import { droppedFile, pickFile } from './io/files';
import HomeScreen from './ui/HomeScreen.vue';
import ViewerScreen from './ui/ViewerScreen.vue';
import { notify } from './ui/notices';
import NoticeList from './ui/NoticeList.vue';
import { preloadDetector } from './state/autoFrame';
import ReviewScreen from './suggestions/review/ReviewScreen.vue';

/** Ce qu'on demande d'ouvrir pendant que des modifications ne sont pas enregistrées */
type Request = OpenedFile | 'pick' | { board: BoardPhoto } | 'to-board' | 'home';
const confirming = ref<Request>();
const openDialog = ref(false);
/** Écran des suggestions des visiteurs */
const reviewing = ref(false);

async function load(file: OpenedFile) {
    try {
        await openPhoto(file);
        preloadDetector();
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
    }
}

/** Ouvrir une photo, après confirmation si des modifications ne sont pas enregistrées */
async function request(what: Request = 'pick') {
    if (session.dirty) {
        confirming.value = what;
        return;
    }
    await proceed(what);
}

async function proceed(what: Request) {
    confirming.value = undefined;
    try {
        if (what === 'to-board') {
            closePhoto();
        } else if (what === 'home') {
            closePhoto();
            closeBoard();
        } else if (typeof what === 'object' && 'board' in what) {
            await openFromImmich(what.board.photo);
            preloadDetector();
        } else {
            const chosen = what === 'pick' ? await pickFile() : what;
            if (chosen) {
                closeBoard();
                await load(chosen);
            }
        }
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
    }
}

/** Fabrication d'un lien de consultation : compléter les visages des photos du partage vérifié */
async function completeShare(link: string, token?: string) {
    try {
        await openLink(link, token);
        preloadDetector();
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
  <ViewerScreen
    v-if="session.file" :key="session.url" :back="!!session.immich && !!flow.board" @open="request()"
    @back="request('to-board')" @home="request('home')"
  />
  <BoardScreen v-else-if="flow.board" @open="request({ board: $event })" @home="request('home')" />
  <ReviewScreen v-else-if="reviewing" @home="reviewing = false" />
  <HomeScreen v-else @choose="request()" @dropped="request" @immich="openDialog = true" @complete="completeShare" @review="reviewing = true" />
  <OpenDialog v-if="openDialog" @close="openDialog = false" @opened="openDialog = false; preloadDetector()" />

  <div v-if="confirming" class="backdrop" @keydown.esc="confirming = undefined">
    <div class="dialog" role="alertdialog" aria-labelledby="confirm-title" aria-describedby="confirm-text">
      <h2 id="confirm-title">Modifications non enregistrées</h2>
      <p id="confirm-text">
        {{ session.immich
          ? 'Les visages ajoutés et les rangs corrigés ne sont pas enregistrés dans Immich : ils seront perdus si vous quittez cette photo.'
          : 'Les modifications de cette photo seront perdues si vous en ouvrez une autre.' }}
      </p>
      <div class="buttons">
        <button type="button" @click="confirming = undefined">Annuler</button>
        <button type="button" class="danger" @click="proceed(confirming!)">Abandonner les modifications</button>
      </div>
    </div>
  </div>

  <NoticeList />
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center; justify-content: center; z-index: 20; padding: 16px; }
.dialog { background: var(--surface); border-radius: 12px; padding: 24px; max-width: 420px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3); }
h2 { margin: 0; font-size: 18px; }
p { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink-2); }
.buttons { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
.buttons button { height: 44px; padding: 0 16px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); font: inherit; font-size: 14px; cursor: pointer; }
.buttons button.danger { border-color: var(--danger); background: var(--danger); color: #fff; font-weight: 600; }
</style>
