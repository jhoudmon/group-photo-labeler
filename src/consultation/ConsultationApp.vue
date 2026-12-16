<script setup lang="ts">
// Consultation (page /voir#<partage>) : les photos d'un partage qui ont des visages (Immich ou outil), sans aucun geste de
// modification. Le partage est lu par le relais du serveur ; la page garde en mémoire, tant qu'elle est ouverte, le
// jeton rendu par la vérification du mot de passe (une page rechargée le redemande).
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { closePhoto, openPhoto, session } from '../state/session';
import { changeDraft, startSuggestions, visitor, type DraftItem } from '../suggestions/visitor';
import { showSignalled, visitorRelay, visitorUi } from '../suggestions/ui';
import ProposalDialog from '../suggestions/ProposalDialog.vue';
import DraftBar from '../suggestions/DraftBar.vue';
import ViewerScreen from '../ui/ViewerScreen.vue';
import NoticeList from '../ui/NoticeList.vue';
import { notify } from '../ui/notices';
import AlbumScreen, { type AlbumPhoto } from './AlbumScreen.vue';
import MessageScreen from './MessageScreen.vue';
import { Relay, RelayError, shareFromFragment, type FacesPhoto } from './relay';
import { facesCount, fileNameFor, photoDetails, photoTitle, shareTitle } from './summary';

const props = defineProps<{ relay: string }>();

type Phase = 'loading' | 'password' | 'expired' | 'withdrawn' | 'unavailable' | 'album' | 'photo';

const phase = ref<Phase>('loading');
const progress = ref('');
const passwordError = ref('');
const busy = ref(false);
const title = ref('');
const photos = ref<AlbumPhoto[]>([]);
const opening = ref<string>();
/** Album de plusieurs photos : « Toutes les photos » ramène à la planche */
const several = ref(false);

const share = shareFromFragment(window.location.hash);
const relay = shallowRef<Relay>();
let named: FacesPhoto[] = [];
let loadId = 0;

/**
 * Refus du relais, sans détail pour le visiteur : lien plus valable ; photos retirées, que seule la personne qui partage
 * peut rendre (téléchargement interdit, album trop grand) ; photos momentanément indisponibles (réessayer suffit)
 */
function fail(error: unknown) {
    const code = error instanceof RelayError ? error.code : undefined;
    if (code === 'mot-de-passe') {
        phase.value = 'password';
    } else if (code === 'lien-expire' || code === 'pas-un-lien') {
        phase.value = 'expired';
    } else if (code === 'telechargement' || code === 'trop-de-photos') {
        phase.value = 'withdrawn';
    } else {
        if (!(error instanceof RelayError)) {
            console.error(error);
        }
        phase.value = 'unavailable';
    }
}

async function load() {
    const current = ++loadId;
    phase.value = 'loading';
    progress.value = '';
    revokeThumbnails();
    try {
        const details = await relay.value!.details();
        title.value = shareTitle(details);
        document.title = `${title.value} · Photos de groupe`;
        named = await relay.value!.photosWithFaces(details.photos, (done, total) => {
            progress.value = total > 1 ? `${done} photos lues sur ${total}` : '';
        });
        if (current !== loadId) {
            return;
        }
        if (named.length === 0) {
            phase.value = 'withdrawn';
            return;
        }
        photos.value = named.map(photo => ({
            id: photo.id,
            title: photoTitle(photo),
            details: photoDetails(photo.metadata),
            faces: facesCount(photo),
        }));
        several.value = named.length > 1;
        startSuggestions(share!, relay.value!).catch(() => undefined);
        if (several.value) {
            phase.value = 'album';
            loadThumbnails(current);
        } else {
            await open(named[0].id);
        }
    } catch (error) {
        if (current === loadId) {
            fail(error);
        }
    }
}

/** Vignettes, une à une, après l'affichage de la planche ; une vignette manquante laisse son cadre vide */
async function loadThumbnails(current: number) {
    for (const photo of photos.value) {
        if (current !== loadId) {
            return;
        }
        try {
            photo.thumbnail = URL.createObjectURL(await relay.value!.thumbnail(photo.id));
        } catch (error) {
            if (error instanceof RelayError && (error.code === 'lien-expire' || error.code === 'mot-de-passe')) {
                fail(error);
                return;
            }
        }
    }
}

function revokeThumbnails() {
    for (const photo of photos.value) {
        if (photo.thumbnail) {
            URL.revokeObjectURL(photo.thumbnail);
        }
    }
    photos.value = [];
}

async function open(id: string) {
    const photo = named.find(p => p.id === id);
    if (!photo || opening.value) {
        return;
    }
    opening.value = id;
    try {
        const bytes = await relay.value!.original(id);
        await openPhoto({ name: fileNameFor(photo.title), bytes }, photo.immich);
        // titre d'Immich, qui fait foi ; rien n'est modifiable : des numéros complétés à l'ouverture ne sont pas une
        // modification
        session.title = photo.title;
        visitorUi.photo = photo.id;
        visitorUi.photoTitle = photo.title;
        visitorUi.signalling = false;
        showSignalled(photo.id);
        session.dirty = false;
        phase.value = 'photo';
    } catch (error) {
        if (error instanceof RelayError && error.code === 'photo-introuvable' && several.value) {
            notify('Cette photo n’est plus disponible.', 'error');
        } else {
            fail(error);
        }
    } finally {
        opening.value = undefined;
    }
}

function back() {
    visitorUi.signalling = false;
    closePhoto();
    phase.value = 'album';
}

async function signIn(password: string) {
    busy.value = true;
    passwordError.value = '';
    try {
        relay.value = relay.value!.withToken(await relay.value!.signIn(password));
        await load();
    } catch (error) {
        if (error instanceof RelayError && error.code === 'mot-de-passe-faux') {
            passwordError.value = 'Mot de passe incorrect.';
        } else if (error instanceof RelayError && error.code === 'trop-d-essais') {
            passwordError.value = error.message;
        } else {
            fail(error);
        }
    } finally {
        busy.value = false;
    }
}

onMounted(() => {
    if (!share) {
        phase.value = 'expired';
        return;
    }
    relay.value = new Relay(props.relay, share);
    load();
    window.addEventListener('beforeunload', onBeforeUnload);
});

/** Le relais suit le jeton du mot de passe : les suggestions passent par le même */
watch(relay, value => (visitorRelay.value = value), { immediate: true });

/** Propositions prêtes mais pas envoyées : le navigateur demande confirmation avant de quitter la page */
function onBeforeUnload(event: BeforeUnloadEvent) {
    if (visitor.draft.length > 0) {
        event.preventDefault();
    }
}

/** Un visage signalé du brouillon déplacé ou redimensionné : son cadre suit */
watch(() => session.faces.filter(f => f.suggestion?.kind === 'draft').map(f => ({ key: f.suggestion!.key, area: { ...f.area } })),
    moved => moved.forEach(({ key, area }) => changeDraft(key, { area })), { deep: true });

/** La proposition vise-t-elle encore une photo du partage et, pour un visage d'Immich, un visage de cette photo ? */
function stillThere(item: DraftItem): boolean {
    const photo = named.find(p => p.id === item.photo);
    return !!photo && (!item.face || photo.immich.some(f => f.id === item.face));
}

onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload);
    loadId++;
    revokeThumbnails();
    closePhoto();
});
</script>

<template>
  <ViewerScreen v-if="phase === 'photo' && session.file" :key="session.url" read-only :back="several" @back="back" />
  <AlbumScreen v-else-if="phase === 'album'" :title="title" :photos="photos" :opening="opening" @open="open" />
  <MessageScreen
    v-else :key="phase" :kind="phase === 'photo' ? 'loading' : phase" :progress="progress"
    :password-error="passwordError" :busy="busy" @password="signIn" @retry="load"
  />
  <DraftBar v-if="visitor.enabled" :still-there="stillThere" />
  <ProposalDialog v-if="visitorUi.dialog" :key="JSON.stringify(visitorUi.dialog)" />
  <NoticeList />
</template>
