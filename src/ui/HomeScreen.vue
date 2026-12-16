<script setup lang="ts">
// Accueil : déposer ou choisir une photo ; en ligne, fabriquer un lien de consultation d'un partage Immich
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { edition } from '../edition/flow';
import LinkDialog from '../consultation/LinkDialog.vue';
import { droppedFile } from '../io/files';
import type { OpenedFile } from '../state/session';
import { online } from '../online';

const emit = defineEmits<{ choose: []; dropped: [file: OpenedFile]; immich: []; complete: [link: string, token?: string]; review: [] }>();
const over = ref(false);
const linkDialog = ref(false);
/** Suggestions des visiteurs en attente de relecture (compteur), relu au retour sur l'onglet */
const pending = ref<number>();

async function count() {
    try {
        pending.value = await edition?.pendingSuggestions();
    } catch {
        pending.value = undefined;
    }
}
const onVisible = () => document.visibilityState === 'visible' && count();
onMounted(() => {
    if (edition) {
        count();
        document.addEventListener('visibilitychange', onVisible);
    }
});
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible));

async function onDrop(event: DragEvent) {
    over.value = false;
    if (!event.dataTransfer) {
        return;
    }
    const file = await droppedFile(event.dataTransfer);
    if (file) {
        emit('dropped', file);
    }
}
</script>

<template>
  <div class="home">
    <header>
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
      <span class="app">Photos de groupe</span>
      <a v-if="online" class="sign-out" :href="online.signOut">Se déconnecter</a>
    </header>
    <main>
      <div class="intro">
        <h1>Qui est sur la photo&nbsp;?</h1>
        <p>
          Nommez les personnes d’une photo de groupe. Les noms sont enregistrés dans la photo elle-même :
          ils la suivent partout, et digiKam, Lightroom ou Immich savent les lire.
        </p>
      </div>
      <div
        class="drop" :class="{ over }"
        @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop"
      >
        <svg aria-hidden="true" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2" /><path d="M21 16l-5-5-9 8" /></svg>
        <span class="drop-title">Déposez une photo ici</span>
        <span class="or">ou</span>
        <button type="button" class="primary" @click="emit('choose')">Choisir une photo</button>
        <span class="formats">JPEG ou PNG</span>
      </div>
      <div v-if="online?.edition" class="share">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="11" r="2" /><path d="M15 9h3M15 13h3" /></svg>
        <div class="share-text">
          <span class="share-title">Compléter les visages d’une photo d’Immich</span>
          <span>Ajouter les visages qu’Immich n’a pas trouvés et corriger les rangs, sans toucher au fichier de la photo.</span>
        </div>
        <button type="button" class="outline" @click="emit('immich')">Ouvrir depuis Immich…</button>
      </div>
      <div v-if="online?.edition" class="share">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><path d="M4 5h16v11H8l-4 4z" /><path d="M8 9h8M8 12h5" /></svg>
        <div class="share-text">
          <span class="share-title">
            Suggestions des visiteurs
            <span v-if="pending" class="counter" :aria-label="`${pending} à relire`">{{ pending }}</span>
          </span>
          <span>{{ pending ? `${pending} suggestion${pending > 1 ? 's' : ''} à relire.` : 'Aucune suggestion à relire.' }} Les noms et les visages proposés par ceux à qui vous avez envoyé un lien.</span>
        </div>
        <button type="button" class="outline" @click="emit('review')">Suggestions…</button>
      </div>
      <div v-if="online?.consultation" class="share">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1" /><path d="M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1" /></svg>
        <div class="share-text">
          <span class="share-title">Montrer un album à quelqu’un</span>
          <span>À partir d’un lien de partage Immich, un lien pour voir les photos de groupe et leurs noms, sans rien pouvoir modifier.</span>
        </div>
        <button type="button" class="outline" @click="linkDialog = true">Lien de consultation…</button>
      </div>
      <div class="privacy">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        <p v-if="online">
          La photo reste sur votre appareil. Seule la détection des visages l’envoie au serveur, qui la traite aussitôt et
          ne la garde pas.
        </p>
        <p v-else>La photo reste sur votre appareil&nbsp;: rien n’est envoyé nulle part.</p>
      </div>
      <div class="next">
        <h2>Ensuite</h2>
        <ol>
          <li>Les visages déjà inscrits dans la photo s’affichent ; un clic sur un visage oublié l’ajoute.</li>
          <li>Donnez un nom à chaque visage et, si vous voulez, un lien.</li>
          <li>Enregistrez la photo.</li>
        </ol>
      </div>
    </main>
    <LinkDialog
      v-if="linkDialog && online?.consultation" :relay="online.consultation" :can-complete="!!online.edition"
      @close="linkDialog = false" @complete="(link, token) => { linkDialog = false; emit('complete', link, token); }"
    />
  </div>
</template>

<style scoped>
.counter { margin-left: 6px; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; background: var(--accent); color: #fff; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; }
.home { min-height: 100vh; display: flex; flex-direction: column; background: var(--ground); }
header {
  min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex; align-items: center; gap: 12px;
  background: var(--surface); border-bottom: 1px solid var(--line);
}
.logo { color: var(--accent); }
.sign-out { margin-left: auto; font-size: 14px; color: var(--muted); }
.sign-out:hover { color: var(--ink); }
.app { font-weight: 700; font-size: 16px; }
main { width: 100%; max-width: 720px; box-sizing: border-box; margin: 0 auto; padding: 64px 16px; display: flex; flex-direction: column; gap: 28px; }
.intro { display: flex; flex-direction: column; gap: 10px; }
h1 { margin: 0; font-size: 34px; line-height: 1.2; }
.intro p { margin: 0; font-size: 17px; line-height: 1.55; color: var(--ink-2); }
.drop {
  border: 2px dashed var(--line-strong); border-radius: 16px; background: var(--surface); padding: 48px 24px;
  display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center;
}
.drop.over { border-color: var(--accent); background: var(--accent-soft); }
.drop-title { font-size: 18px; font-weight: 600; }
.or, .formats { font-size: 14px; color: var(--muted); }
.primary {
  height: 48px; padding: 0 24px; border: 0; border-radius: 10px; background: var(--accent); color: #fff;
  font: inherit; font-size: 16px; font-weight: 600; cursor: pointer;
}
.primary:hover { background: var(--accent-strong); }
.share {
  display: flex; flex-wrap: wrap; align-items: center; gap: 16px; background: var(--surface); border: 1px solid var(--line);
  border-radius: 16px; padding: 20px 24px;
}
.share-text { flex: 1 1 260px; display: flex; flex-direction: column; gap: 4px; font-size: 14px; line-height: 1.5; color: var(--ink-2); }
.share-title { font-size: 16px; font-weight: 600; color: var(--ink); }
.outline {
  height: 44px; padding: 0 18px; border: 1px solid var(--accent); border-radius: 10px; background: var(--surface);
  color: var(--accent); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.outline:hover { background: var(--accent-soft); }
.privacy { display: flex; gap: 12px; align-items: flex-start; background: var(--accent-soft); border-radius: 12px; padding: 16px 18px; color: var(--accent-ink); }
.privacy svg { flex: 0 0 auto; }
.privacy p { margin: 0; font-size: 14px; line-height: 1.55; }
.next { display: flex; flex-direction: column; gap: 10px; }
h2 { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--muted); }
ol { margin: 0; padding-left: 20px; font-size: 15px; line-height: 1.7; color: var(--ink-2); }
</style>
