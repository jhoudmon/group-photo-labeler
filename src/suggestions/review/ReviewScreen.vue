<script setup lang="ts">
// Suggestions des visiteurs (personne qui partage, groupe maphoto-partage) : « À relire », regroupées par photo, l'état de
// chaque visage relu dans Immich à l'ouverture, au retour sur l'onglet (après des corrections faites dans Immich, ouvert
// dans un autre onglet) et avec « Actualiser » ; « Historique », par photo, avec la recherche.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { edition } from '../../edition/flow';
import type { ReviewPhoto, ReviewSuggestion } from '../../edition/api';
import { online } from '../../online';
import { notify } from '../../ui/notices';
import SuggestionRow from './SuggestionRow.vue';

const emit = defineEmits<{ home: [] }>();

const tab = ref<'attente' | 'historique'>('attente');
const photos = ref<ReviewPhoto[]>([]);
const pending = ref(0);
const loading = ref(false);
const error = ref('');
const search = ref('');
const thumbnails = ref<Record<string, string>>({});
let loadId = 0;
let searchTimer = 0;

async function load() {
    const current = ++loadId;
    loading.value = true;
    error.value = '';
    try {
        const [list, count] = await Promise.all([edition!.suggestions(tab.value, search.value), edition!.pendingSuggestions()]);
        if (current !== loadId) {
            return;
        }
        photos.value = list;
        pending.value = count;
        for (const photo of list) {
            if (!thumbnails.value[photo.id] && !photo.absente) {
                edition!.photoThumbnail(photo.id)
                    .then(blob => (thumbnails.value = { ...thumbnails.value, [photo.id]: URL.createObjectURL(blob) }))
                    .catch(() => undefined);
            }
        }
    } catch (e) {
        if (current === loadId) {
            error.value = e instanceof Error ? e.message : String(e);
        }
    } finally {
        if (current === loadId) {
            loading.value = false;
        }
    }
}

function onChanged(message?: string) {
    if (message) {
        notify(message);
    }
    load();
}

/** Retour sur l'onglet : les corrections faites dans Immich apparaissent */
function onVisible() {
    if (document.visibilityState === 'visible' && tab.value === 'attente') {
        load();
    }
}

watch(tab, () => {
    photos.value = [];
    load();
});
watch(search, () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(load, 300);
});

onMounted(() => {
    load();
    document.addEventListener('visibilitychange', onVisible);
});
onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisible);
    window.clearTimeout(searchTimer);
    Object.values(thumbnails.value).forEach(url => URL.revokeObjectURL(url));
});

/** Suggestions d'une photo regroupées par visage (plusieurs propositions sur un même visage se lisent ensemble) */
function byFace(list: ReviewSuggestion[]): ReviewSuggestion[][] {
    const groups = new Map<string, ReviewSuggestion[]>();
    for (const s of list) {
        const key = s.immich?.visage ?? s.visage ?? `signal:${s.id}`;
        groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.values()].map(g => g.sort((a, b) => a.cree.localeCompare(b.cree)));
}

const photoLink = (id: string) => (online?.immich ? `${online.immich}/photos/${encodeURIComponent(id)}` : '');
const count = (n: number) => `${n} suggestion${n > 1 ? 's' : ''}`;
</script>

<template>
  <div class="review">
    <header>
      <button type="button" class="back" @click="emit('home')">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
        Accueil
      </button>
      <h1>Suggestions des visiteurs</h1>
      <nav class="tabs" aria-label="Suggestions">
        <button type="button" :aria-pressed="tab === 'attente'" @click="tab = 'attente'">À relire<span v-if="pending" class="counter">{{ pending }}</span></button>
        <button type="button" :aria-pressed="tab === 'historique'" @click="tab = 'historique'">Historique</button>
      </nav>
      <button type="button" class="refresh" :disabled="loading" @click="load">Actualiser</button>
    </header>
    <main>
      <label v-if="tab === 'historique'" class="search">
        <span>Rechercher</span>
        <input v-model="search" type="search" placeholder="Nom proposé, personne d’Immich, auteur, mot du commentaire">
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-else-if="loading && photos.length === 0" class="empty">Chargement… Les visages sont relus dans Immich.</p>
      <p v-else-if="photos.length === 0" class="empty">
        {{ tab === 'attente' ? 'Aucune suggestion à relire.' : search ? 'Aucune suggestion ne correspond.' : 'L’historique est vide.' }}
      </p>
      <section v-for="photo in photos" :key="photo.id" class="photo">
        <div class="photo-head">
          <img v-if="thumbnails[photo.id]" :src="thumbnails[photo.id]" alt="">
          <span v-else class="thumb placeholder" aria-hidden="true" />
          <div class="photo-text">
            <h2>{{ photo.titre || 'Photo sans titre' }}</h2>
            <span>{{ count(photo.suggestions.length) }}</span>
            <span v-if="photo.absente" class="gone">Cette photo n’est plus dans Immich.</span>
          </div>
          <a v-if="photoLink(photo.id) && !photo.absente" :href="photoLink(photo.id)" target="_blank" rel="noopener noreferrer">Ouvrir la photo dans Immich ↗</a>
        </div>
        <div v-for="group in byFace(photo.suggestions)" :key="group[0].id" class="face-group" :class="{ several: group.length > 1 }">
          <span v-if="group.length > 1" class="same">{{ group.length }} propositions sur ce visage</span>
          <ul>
            <SuggestionRow v-for="s in group" :key="`${s.id}-${s.etat}-${s.immich?.etat}`" :suggestion="s" :history="tab === 'historique'" @changed="onChanged" />
          </ul>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.review { min-height: 100vh; display: flex; flex-direction: column; }
header {
  position: sticky; top: 0; z-index: 5; min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex;
  align-items: center; gap: 16px; flex-wrap: wrap; background: var(--surface); border-bottom: 1px solid var(--line);
}
h1 { margin: 0; font-size: 18px; flex: 1 1 auto; }
.back, .refresh, .tabs button {
  height: 40px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface);
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer; display: flex; align-items: center; gap: 6px;
}
.tabs { display: flex; gap: 4px; }
.tabs button[aria-pressed='true'] { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-strong); font-weight: 600; }
.counter { min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; background: var(--accent); color: #fff; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; }
main { width: min(860px, 100%); box-sizing: border-box; margin: 0 auto; padding: 20px; display: flex; flex-direction: column; gap: 20px; }
.search { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
.search input { font: inherit; font-size: 15px; font-weight: 400; padding: 9px 10px; border: 1px solid var(--line-strong); border-radius: 8px; }
.empty, .error { margin: 0; color: var(--muted); }
.error { color: var(--danger); }
.photo { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 16px 18px; }
.photo-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 6px; }
.photo-head img, .thumb { width: 96px; height: 72px; object-fit: cover; border-radius: 8px; background: var(--surface-2); }
.photo-text { display: flex; flex-direction: column; gap: 2px; flex: 1 1 auto; min-width: 0; font-size: 13px; color: var(--muted); }
.photo-text h2 { margin: 0; font-size: 16px; color: var(--ink); }
.photo-head a { font-size: 13px; color: var(--accent-strong); }
.gone { color: var(--danger); font-weight: 600; }
.face-group ul { list-style: none; margin: 0; padding: 0; }
.face-group.several { border-left: 3px solid var(--unnamed); padding-left: 12px; margin: 8px 0; }
.same { display: block; font-size: 12px; font-weight: 600; color: var(--unnamed-ink); padding-top: 8px; }
</style>
