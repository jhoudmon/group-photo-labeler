<script setup lang="ts">
// Planche d'un album ou d'un partage d'Immich, dans l'outil : les photos qui ont des visages (Immich ou fichier), ce
// qu'Immich en sait, et ce que le fichier a de plus ; cliquer une photo l'ouvre pour la compléter
import { online } from '../online';
import { flow, type BoardPhoto } from './flow';

const emit = defineEmits<{ open: [item: BoardPhoto]; home: [] }>();

function immichCount(item: BoardPhoto): string {
    const faces = item.photo.immich.length;
    const named = item.photo.immich.filter(f => f.name.trim()).length;
    if (faces === 0) {
        return 'Aucun visage dans Immich';
    }
    const total = `${faces} visage${faces > 1 ? 's' : ''} dans Immich`;
    if (named === faces) {
        return `${total}, tous nommés`;
    }
    return named === 0 ? `${total}, aucun nommé` : `${total}, dont ${named} nommé${named > 1 ? 's' : ''}`;
}

function fileCount(item: BoardPhoto): string {
    const inFile = item.photo.fileFaces.length;
    return `${inFile} visage${inFile > 1 ? 's' : ''} dans le fichier, dont ${item.photo.missing} absent${item.photo.missing > 1 ? 's' : ''} d’Immich`;
}
</script>

<template>
  <div class="board">
    <header>
      <button type="button" class="back" @click="emit('home')">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
        Accueil
      </button>
      <span class="app">Photos de groupe</span>
      <a v-if="online" class="sign-out" :href="online.signOut">Se déconnecter</a>
    </header>
    <main v-if="flow.board">
      <div class="intro">
        <h1>{{ flow.board.title }}</h1>
        <p v-if="flow.board.loading" role="status">Lecture des photos… {{ flow.board.progress }}</p>
        <p v-else-if="flow.board.error" class="error" role="alert">{{ flow.board.error }}</p>
        <p v-else-if="flow.board.photos.length === 0">Aucune photo n’a de visages, ni dans Immich ni dans le fichier.</p>
        <p v-else>
          {{ flow.board.photos.length }} photo{{ flow.board.photos.length > 1 ? 's' : '' }} avec des visages. Ouvrez-en une
          pour ajouter les visages qui manquent et corriger les rangs.
        </p>
      </div>
      <ul class="grid">
        <li v-for="item in flow.board.photos" :key="item.photo.id">
          <button type="button" class="card" :disabled="!!flow.opening" @click="emit('open', item)">
            <span class="thumb">
              <img v-if="item.thumbnail" :src="item.thumbnail" alt="">
              <span v-if="item.completed" class="tag">Complétée aujourd’hui</span>
              <span v-if="flow.opening === item.photo.id" class="opening" role="status">Ouverture…</span>
            </span>
            <span class="text">
              <span class="title">{{ item.photo.title || 'Photo sans titre' }}</span>
              <span class="faces">{{ immichCount(item) }}</span>
              <span v-if="item.photo.missing > 0" class="missing">{{ fileCount(item) }}</span>
            </span>
          </button>
        </li>
      </ul>
    </main>
  </div>
</template>

<style scoped>
.board { min-height: 100vh; background: var(--ground); }
header {
  min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex; align-items: center; gap: 12px;
  background: var(--surface); border-bottom: 1px solid var(--line);
}
.back {
  height: 40px; padding: 0 12px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  display: flex; align-items: center; gap: 6px; font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.app { font-weight: 700; font-size: 16px; }
.sign-out { margin-left: auto; font-size: 13px; color: var(--muted); }
main { max-width: 1120px; margin: 0 auto; padding: 40px 20px; display: flex; flex-direction: column; gap: 24px; }
.intro { display: flex; flex-direction: column; gap: 6px; }
h1 { margin: 0; font-size: 30px; line-height: 1.2; }
.intro p { margin: 0; font-size: 15px; color: var(--ink-2); }
.intro .error { color: var(--danger, #b3261e); }
.grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 24px; }
.card {
  width: 100%; padding: 0; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; background: var(--surface);
  display: flex; flex-direction: column; text-align: left; font: inherit; color: var(--ink); cursor: pointer;
}
.card:hover:not(:disabled) { border-color: var(--accent); }
.card:disabled { cursor: progress; }
.thumb { position: relative; display: block; aspect-ratio: 4 / 3; background: var(--stage); }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.tag { position: absolute; top: 10px; left: 10px; padding: 3px 10px; border-radius: 12px; background: var(--accent); color: #fff; font-size: 12px; font-weight: 600; }
.opening {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(20, 18, 16, 0.6); color: #fff; font-size: 14px; font-weight: 600;
}
.text { padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.title { font-size: 16px; font-weight: 600; }
.faces { margin-top: 4px; font-size: 13px; font-weight: 600; color: var(--accent-strong); }
.missing { font-size: 13px; font-weight: 600; color: var(--unnamed-ink); }
</style>
