<script setup lang="ts">
// Une suggestion à relire, selon l'état de son visage dans Immich :
// - isolé (aucune personne) : la personne choisie, puis « Accepter » (le visage lui est rattaché) ;
// - rattaché à une personne, nommée ou non : rien n'est écrit d'ici ; l'analyse et les corrections se font dans Immich
//   (liens), puis la suggestion se classe « Fait dans Immich » ou « Refuser » ;
// - signalé, absent d'Immich : cadre ajustable et personne choisie, puis « Créer le visage et accepter » ;
// - visage ou photo disparus d'Immich : « Fait dans Immich » ou « Refuser ».
// Dans l'historique : ce qui en a été fait, et « Effacer ».
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { edition } from '../../edition/flow';
import { EditionError, type ReviewSuggestion } from '../../edition/api';
import { online } from '../../online';
import PersonPicker, { type Chosen } from './PersonPicker.vue';
import FrameAdjuster from './FrameAdjuster.vue';

const props = defineProps<{ suggestion: ReviewSuggestion; history?: boolean }>();
const emit = defineEmits<{ changed: [message?: string] }>();

const thumbnail = ref('');
const person = ref<Chosen>();
const adjusting = ref(false);
const frame = ref({
    x: props.suggestion.cadre.x + props.suggestion.cadre.largeur / 2, y: props.suggestion.cadre.y + props.suggestion.cadre.hauteur / 2,
    w: props.suggestion.cadre.largeur, h: props.suggestion.cadre.hauteur,
});
const busy = ref(false);
const error = ref('');
const confirmErase = ref(false);

onMounted(() => {
    edition?.suggestionThumbnail(props.suggestion.id)
        .then(blob => (thumbnail.value = URL.createObjectURL(blob)))
        .catch(() => undefined);
});
onBeforeUnmount(() => thumbnail.value && URL.revokeObjectURL(thumbnail.value));

const s = computed(() => props.suggestion);
const state = computed(() => s.value.immich?.etat);
const kind = computed(() => ({ nommer: 'Nom proposé', 'autre-nom': 'Autre nom proposé', signaler: 'Visage signalé' })[s.value.sorte]);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

const photoLink = computed(() => (online?.immich ? `${online.immich}/photos/${encodeURIComponent(s.value.photo)}` : ''));
const personId = computed(() => (props.history ? s.value.personne : s.value.immich?.personne));
const personLink = computed(() => (online?.immich && personId.value ? `${online.immich}/people/${encodeURIComponent(personId.value)}` : ''));

const outcome = computed(() => ({
    acceptee: 'Acceptée', traitee: 'Traitée dans Immich', refusee: 'Refusée', attente: 'En attente',
})[s.value.etat]);

async function act(action: () => Promise<unknown>) {
    busy.value = true;
    error.value = '';
    try {
        await action();
        emit('changed');
    } catch (e) {
        if (e instanceof EditionError && e.code === 'visage-trouve') {
            emit('changed', e.message);
            return;
        }
        error.value = e instanceof Error ? e.message : String(e);
    } finally {
        busy.value = false;
    }
}

function accept() {
    if (!person.value) {
        return;
    }
    const chosen = 'id' in person.value ? { id: person.value.id } : { newName: person.value.newName };
    act(() => edition!.accept(s.value.id, chosen, state.value === 'a-creer' ? frame.value : undefined));
}

const classify = (to: 'traitee' | 'refusee') => act(() => edition!.classify(s.value.id, to));
const erase = () => act(() => edition!.erase(s.value.id));
</script>

<template>
  <li class="row">
    <img v-if="thumbnail" class="face" :src="thumbnail" alt="">
    <span v-else class="face placeholder" aria-hidden="true" />
    <div class="body">
      <div class="proposal">
        <span class="kind">{{ kind }}</span>
        <strong class="name">{{ s.nom ? `« ${s.nom} »` : 'sans nom' }}</strong>
        <span v-if="history" class="badge" :class="s.etat">{{ outcome }}</span>
      </div>
      <p v-if="s.commentaire" class="comment">{{ s.commentaire }}</p>
      <span class="meta">par {{ s.auteur }}, le {{ day(s.cree) }}<template v-if="history && s.traite"> · relue le {{ day(s.traite) }}</template></span>

      <template v-if="history">
        <span v-if="s.personneNom || s.personne" class="immich">
          Personne d’Immich&nbsp;: <strong>{{ s.personneNom || 'sans nom' }}</strong>
          <a v-if="personLink" :href="personLink" target="_blank" rel="noopener noreferrer">Ouvrir la personne dans Immich ↗</a>
        </span>
        <div class="actions">
          <template v-if="confirmErase">
            <span>Effacer cette suggestion de l’historique&nbsp;?</span>
            <button type="button" class="danger" :disabled="busy" @click="erase">Effacer</button>
            <button type="button" @click="confirmErase = false">Garder</button>
          </template>
          <button v-else type="button" class="quiet" @click="confirmErase = true">Effacer</button>
        </div>
      </template>

      <template v-else-if="state === 'isole'">
        <span class="immich">Dans Immich&nbsp;: visage rattaché à aucune personne.</span>
        <PersonPicker v-model="person" :initial="s.nom" />
        <div class="actions">
          <button type="button" class="primary" :disabled="!person || busy" @click="accept">Accepter</button>
          <button type="button" :disabled="busy" @click="classify('refusee')">Refuser</button>
        </div>
      </template>

      <template v-else-if="state === 'personne'">
        <span class="immich">
          Dans Immich&nbsp;:
          <template v-if="s.immich?.personneNom">rattaché à <strong>{{ s.immich.personneNom }}</strong></template>
          <template v-else>dans un groupe de visages sans nom</template>.
          À vérifier et corriger dans Immich, puis à classer ici.
        </span>
        <div class="links">
          <a v-if="photoLink" :href="photoLink" target="_blank" rel="noopener noreferrer">Ouvrir la photo dans Immich ↗</a>
          <a v-if="personLink" :href="personLink" target="_blank" rel="noopener noreferrer">Ouvrir la personne dans Immich ↗</a>
        </div>
        <div class="actions">
          <button type="button" class="primary" :disabled="busy" @click="classify('traitee')">Fait dans Immich</button>
          <button type="button" :disabled="busy" @click="classify('refusee')">Refuser</button>
        </div>
      </template>

      <template v-else-if="state === 'a-creer'">
        <span class="immich">Absent d’Immich&nbsp;: le visage y sera créé, rattaché à la personne choisie.</span>
        <FrameAdjuster v-if="adjusting" v-model="frame" :photo="s.photo" />
        <button v-else type="button" class="quiet" @click="adjusting = true">Voir et ajuster le cadre</button>
        <PersonPicker v-model="person" :initial="s.nom" />
        <div class="actions">
          <button type="button" class="primary" :disabled="!person || busy" @click="accept">Créer le visage et accepter</button>
          <button type="button" :disabled="busy" @click="classify('refusee')">Refuser</button>
        </div>
      </template>

      <template v-else>
        <span class="immich">
          {{ state === 'photo-absente' ? 'Cette photo n’est plus dans Immich.' : 'Ce visage n’est plus sur la photo dans Immich.' }}
        </span>
        <div class="actions">
          <button type="button" :disabled="busy" @click="classify('traitee')">Fait dans Immich</button>
          <button type="button" :disabled="busy" @click="classify('refusee')">Refuser</button>
        </div>
      </template>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
    </div>
  </li>
</template>

<style scoped>
.row { display: flex; gap: 14px; padding: 12px 0; border-top: 1px solid var(--line); }
.face { width: 72px; height: 72px; border-radius: 8px; object-fit: cover; flex: 0 0 auto; background: var(--surface-2); }
.body { display: flex; flex-direction: column; gap: 6px; min-width: 0; flex: 1 1 auto; }
.proposal { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.kind { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.03em; }
.name { font-size: 16px; overflow-wrap: anywhere; }
.comment { margin: 0; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--surface-2); padding: 6px 10px; border-radius: 8px; }
.meta { font-size: 12px; color: var(--muted); }
.immich { font-size: 13px; line-height: 1.5; }
.immich a, .links a { margin-left: 8px; color: var(--accent-strong); font-size: 13px; }
.links { display: flex; gap: 14px; flex-wrap: wrap; }
.links a { margin-left: 0; }
.badge { font-size: 12px; padding: 2px 8px; border-radius: 10px; background: var(--surface-2); }
.badge.acceptee { background: #e7f4ea; color: #1f5130; }
.badge.traitee { background: var(--accent-soft); color: var(--accent-strong); }
.badge.refusee { background: #f6e3e1; color: #8a2a1f; }
.actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
.actions button, .quiet {
  height: 36px; padding: 0 14px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface);
  font: inherit; font-size: 14px; cursor: pointer; color: var(--ink); align-self: flex-start;
}
.actions button.primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.actions button.danger { border-color: var(--danger); background: var(--danger); color: #fff; }
.quiet { height: 32px; font-size: 13px; }
button:disabled { opacity: 0.55; cursor: default; }
.error { margin: 0; color: var(--danger); font-size: 13px; }
</style>
