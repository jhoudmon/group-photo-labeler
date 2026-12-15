<script setup lang="ts">
// Consultation d'un album : planche des seules photos qui ont des visages (Immich ou outil) ; toucher une photo l'ouvre
import { compact } from '../ui/layout';

export interface AlbumPhoto {
    id: string;
    title: string;
    /** Date en toutes lettres et lieu, réunis */
    details: string;
    /** « 62 visages, dont 1 nommé » */
    faces: string;
    /** Vignette (adresse d'un blob), dès qu'elle est arrivée */
    thumbnail?: string;
}

defineProps<{ title: string; photos: AlbumPhoto[]; opening?: string }>();
const emit = defineEmits<{ open: [id: string] }>();
</script>

<template>
  <div class="album" :class="{ compact }">
    <header>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
      <span class="app">Photos de groupe</span>
      <span v-if="!compact" class="note">Consultation&nbsp;: rien ne peut être modifié</span>
    </header>
    <main>
      <div class="intro">
        <h1>{{ title }}</h1>
        <p>{{ photos.length }} photos de groupe. Touchez une photo pour voir qui est qui.</p>
      </div>
      <ul class="grid">
        <li v-for="photo in photos" :key="photo.id">
          <button type="button" class="card" :disabled="!!opening" @click="emit('open', photo.id)">
            <span class="thumb">
              <img v-if="photo.thumbnail" :src="photo.thumbnail" alt="">
              <span v-if="opening === photo.id" class="opening" role="status">Ouverture…</span>
            </span>
            <span class="text">
              <span class="title">{{ photo.title }}</span>
              <span v-if="photo.details" class="details">{{ photo.details }}</span>
              <span class="faces">{{ photo.faces }}</span>
            </span>
          </button>
        </li>
      </ul>
      <p v-if="compact" class="note bottom">Consultation&nbsp;: rien ne peut être modifié</p>
    </main>
  </div>
</template>

<style scoped>
.album { min-height: 100vh; min-height: 100dvh; background: var(--ground); }
header {
  min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex; align-items: center; gap: 12px;
  background: var(--surface); border-bottom: 1px solid var(--line);
}
.compact header { min-height: 56px; padding: 8px 16px; gap: 10px; }
.logo { color: var(--accent); flex: 0 0 auto; }
.app { font-weight: 700; font-size: 16px; }
.note { margin-left: auto; font-size: 13px; color: var(--muted); }
.note.bottom { margin: 8px 0 0; text-align: center; font-size: 12px; }
main { max-width: 1120px; margin: 0 auto; padding: 40px 20px; display: flex; flex-direction: column; gap: 24px; }
.compact main { padding: 20px 16px; gap: 16px; }
.intro { display: flex; flex-direction: column; gap: 6px; }
h1 { margin: 0; font-size: 30px; line-height: 1.2; }
.compact h1 { font-size: 22px; line-height: 1.25; }
.intro p { margin: 0; font-size: 15px; color: var(--ink-2); }
.grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 24px; }
.compact .grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
.card {
  width: 100%; padding: 0; border: 1px solid var(--line); border-radius: 14px; overflow: hidden; background: var(--surface);
  display: flex; flex-direction: column; text-align: left; font: inherit; color: var(--ink); cursor: pointer;
}
.card:hover:not(:disabled) { border-color: var(--accent); }
.card:disabled { cursor: progress; }
.compact .card { flex-direction: row; align-items: center; gap: 12px; border-radius: 12px; }
.thumb { position: relative; display: block; aspect-ratio: 4 / 3; background: var(--stage); }
.compact .thumb { flex: 0 0 132px; height: 96px; aspect-ratio: auto; }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.opening {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  background: rgba(20, 18, 16, 0.6); color: #fff; font-size: 14px; font-weight: 600;
}
.text { padding: 14px 16px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.compact .text { padding: 8px 12px 8px 0; gap: 3px; }
.title { font-size: 16px; font-weight: 600; }
.compact .title { font-size: 15px; }
.details { font-size: 14px; color: var(--muted); }
.compact .details { font-size: 13px; }
.faces { margin-top: 4px; font-size: 13px; font-weight: 600; color: var(--accent-strong); }
.compact .faces { margin-top: 0; font-size: 12px; }
</style>
