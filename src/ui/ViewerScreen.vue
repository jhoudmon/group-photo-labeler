<script setup lang="ts">
// Visionneuse : barre d'actions, photo, panneau de la photo et des visages.
// Sur téléphone : en-tête compact et menu ⋮, photo en plein écran, panneau du bas pour le visage touché,
// « La photo et les visages » en plein écran.
// En consultation (`readOnly`) : aucun geste de modification ; exports seulement, et « Toutes les photos » (`back`)
// pour revenir à la planche d'un album. Photo d'Immich ouverte dans l'outil (`session.immich`) : visages d'Immich
// verrouillés, visages ajoutés, « Rangs… », « Enregistrer dans Immich » ; ni titre, date ou lieu, ni fichier à enregistrer
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { dateValue, displayMetadata, markSaved, mergeFrom, photoFaces, removeFace, savedBytes, session, updateFace } from '../state/session';
import { visitor } from '../suggestions/visitor';
import { visitorUi } from '../suggestions/ui';
import { compact } from './layout';
import FaceSheet from './FaceSheet.vue';
import PhoneMenu, { type PhoneAction } from './PhoneMenu.vue';
import { formatDateLong } from '../domain/date';
import { download, pickFile, replaceFile } from '../io/files';
import { createViewport } from './viewport';
import PhotoStage from './PhotoStage.vue';
import PhotoPanel from './PhotoPanel.vue';
import RenumberPanel from './RenumberPanel.vue';
import { cancelRenumber, preview, startRenumber } from '../state/renumber';
import { notify } from './notices';
import ExportMenu, { type ExportKind } from './ExportMenu.vue';
import { captionedPhoto, numberedPhoto } from '../io/exports';
import { exportName } from '../domain/caption';
import { detectAllFaces } from '../state/autoFrame';
import { DETECTION_NOTICE, online } from '../online';
import ImmichFaceEditor from '../edition/ImmichFaceEditor.vue';
import SaveDialog from '../edition/SaveDialog.vue';
import { immichChanges } from '../state/session';

const props = defineProps<{ readOnly?: boolean; back?: boolean }>();
const emit = defineEmits<{ open: []; back: []; home: [] }>();

/** Nom de la photo : son titre en consultation (le visiteur ne connaît pas le fichier), son fichier sinon */
const heading = computed(() => (props.readOnly ? session.title || 'Photo de groupe'
    : session.immich ? session.title || 'Photo sans titre' : session.title || session.file?.name));

/** Photo d'Immich : ce que l'enregistrement écrira, annoncé sur son bouton */
const immichSave = computed(() => {
    if (!session.immich) {
        return '';
    }
    const { faces, moved } = immichChanges();
    const parts = [
        faces.length > 0 ? `${faces.length} visage${faces.length > 1 ? 's' : ''}` : '',
        moved > 0 ? `${moved} rang${moved > 1 ? 's' : ''}` : '',
    ].filter(Boolean);
    return parts.length > 0 ? `Enregistrer dans Immich (${parts.join(', ')})` : 'Enregistrer dans Immich';
});
const saveDialog = ref(false);

function openSaveDialog() {
    applyEdits();
    selectedId.value = undefined;
    if (session.dirty) {
        saveDialog.value = true;
    }
}

const viewport = createViewport();
const stage = ref<InstanceType<typeof PhotoStage>>();
const selectedId = ref<number>();
const listHoverId = ref<number>();
const saving = ref(false);
const exporting = ref(false);
/** Détection en cours : avancement de 0 à 1, et de quoi l'arrêter */
const detection = ref<{ progress: number; stop: AbortController }>();

const canReplace = computed(() => !!session.file?.handle);

// ---------- téléphone ----------

const sheet = ref<InstanceType<typeof FaceSheet>>();
const menuOpen = ref(false);
const panelOpen = ref(false);
const selectedFace = computed(() => session.faces.find(f => f.id === selectedId.value));

/** Sous le titre : lieu, date et nombre de visages */
const subtitle = computed(() => {
    const place = [session.location.city, session.location.country].filter(Boolean).join(', ') || session.location.sublocation;
    const date = dateValue();
    const when = date.ok && date.xmp ? formatDateLong(date.xmp) : '';
    const shown = photoFaces().length;
    const count = `${shown} visage${shown > 1 ? 's' : ''}`;
    return [place, when, count].filter(Boolean).join(' · ');
});

/** Garde ce qui est tapé (éditeur de l'ordinateur ou panneau du téléphone) */
function applyEdits() {
    stage.value?.applyEditor();
    const current = sheet.value?.current();
    if (current && selectedFace.value) {
        updateFace(selectedFace.value, current.name, current.link);
    }
}

/** Visage touché ou ajouté ; sur téléphone, la photo se décale pour qu'il ne soit pas caché par le panneau du bas */
async function select(id: number | undefined) {
    if (id !== selectedId.value) {
        applyEdits();
    }
    selectedId.value = id;
    const face = selectedFace.value;
    if (!compact.value || !face) {
        return;
    }
    await nextTick();
    const sheetHeight = sheet.value?.$el?.getBoundingClientRect().height ?? 240;
    const view = viewport.view;
    const bottom = (face.area.y + face.area.h / 2) * view.imageHeight * view.scale + view.y;
    const room = view.frameHeight - sheetHeight - 16;
    if (bottom > room) {
        viewport.panBy(0, room - bottom);
    }
}

function onSheetSave(name: string, link: string) {
    if (selectedFace.value) {
        updateFace(selectedFace.value, name, link);
    }
}

function onSheetRemove() {
    if (selectedFace.value) {
        removeFace(selectedFace.value);
    }
    selectedId.value = undefined;
}

function onPhoneAction(action: PhoneAction) {
    const actions: Record<PhoneAction, () => unknown> = {
        panel: () => (panelOpen.value = true),
        open: () => emit('open'),
        detect: detectFaces,
        merge: addFromOtherPhoto,
        numbered: () => exportPhoto('numbered'),
        captioned: () => exportPhoto('captioned'),
        save: () => (session.immich ? openSaveDialog() : save()),
        copy: saveCopy,
        signal: startSignal,
    };
    actions[action]();
}

/** Consultation : le prochain toucher sur la photo pose le cadre d'un visage oublié */
function startSignal() {
    selectedId.value = undefined;
    visitorUi.signalling = !visitorUi.signalling;
    if (visitorUi.signalling) {
        notify('Touchez le visage oublié, de préférence sur le nez.');
    }
}

function pick(id: number) {
    applyEdits();
    panelOpen.value = false;
    selectedId.value = id;
    const face = session.faces.find(f => f.id === id);
    if (face) {
        viewport.centerOn(face.area.x, face.area.y, face.area.h);
    }
}

function prepare(): Uint8Array | undefined {
    applyEdits();
    try {
        return savedBytes();
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
        return undefined;
    }
}

async function save() {
    const handle = session.file?.handle;
    const bytes = prepare();
    if (!bytes || !handle) {
        return;
    }
    saving.value = true;
    try {
        await replaceFile(handle, bytes);
        markSaved(bytes);
        notify('Photo enregistrée.');
    } catch (error) {
        notify(`Enregistrement impossible : ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
        saving.value = false;
    }
}

function saveCopy() {
    const bytes = prepare();
    if (!bytes || !session.file || !session.info) {
        return;
    }
    download(bytes, session.file.name, session.info.format === 'png' ? 'image/png' : 'image/jpeg');
    if (!canReplace.value) {
        markSaved(bytes);
    }
    notify('Copie téléchargée.');
}

async function addFromOtherPhoto() {
    applyEdits();
    try {
        const other = await pickFile();
        if (!other) {
            return;
        }
        const count = mergeFrom(other.bytes);
        notify(count === 0 ? 'Aucun nouveau visage : ils sont tous déjà là.' : `${count} visage${count > 1 ? 's' : ''} ajouté${count > 1 ? 's' : ''}.`);
    } catch (error) {
        notify(error instanceof Error ? error.message : String(error), 'error');
    }
}

/** Photo numérotée ou légendée, téléchargée à côté de l'originale ; reprend les modifications non enregistrées */
async function exportPhoto(kind: ExportKind) {
    applyEdits();
    if (!session.file) {
        return;
    }
    exporting.value = true;
    try {
        const image = new Image();
        image.src = session.url;
        await image.decode();
        const source = {
            image,
            width: session.width,
            height: session.height,
            metadata: displayMetadata(),
            faces: photoFaces().map(f => ({ area: f.area, name: f.name, number: f.number, row: f.row })),
        };
        const bytes = kind === 'numbered' ? await numberedPhoto(source) : await captionedPhoto(source);
        const name = exportName(session.file.name, kind === 'numbered' ? 'numerotee' : 'legendee');
        download(bytes, name, 'image/jpeg');
        notify(`${kind === 'numbered' ? 'Photo numérotée' : 'Photo légendée'} téléchargée (${name}).`);
    } catch (error) {
        notify(`Export impossible : ${error instanceof Error ? error.message : String(error)}`, 'error');
    } finally {
        exporting.value = false;
    }
}

/** Détecte tous les visages ; n'ajoute que ceux qui manquent */
async function detectFaces() {
    applyEdits();
    selectedId.value = undefined;
    const stop = new AbortController();
    detection.value = { progress: 0, stop };
    try {
        const count = await detectAllFaces({
            signal: stop.signal,
            progress: (done, total) => detection.value && (detection.value.progress = done / total),
        });
        notify(count === 0
            ? 'Aucun nouveau visage trouvé.'
            : `${count} visage${count > 1 ? 's' : ''} ajouté${count > 1 ? 's' : ''}. Retirez ceux qui n’en sont pas.`);
    } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
            notify(`Détection impossible : ${error instanceof Error ? error.message : String(error)}`, 'error');
        }
    } finally {
        detection.value = undefined;
    }
}

onBeforeUnmount(() => detection.value?.stop.abort());

function renumber() {
    stage.value?.applyEditor();
    selectedId.value = undefined;
    startRenumber();
}

onBeforeUnmount(cancelRenumber);

function onKey(event: KeyboardEvent) {
    if (props.readOnly) {
        if (event.key === 'Escape' && visitorUi.signalling) {
            visitorUi.signalling = false;
        }
        return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !preview.active) {
        event.preventDefault();
        if (session.immich) {
            openSaveDialog();
        } else if (canReplace.value) {
            save();
        } else {
            saveCopy();
        }
    }
}

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="viewer" :class="{ compact }">
    <header v-if="compact" class="phone" :class="{ 'with-back': back }">
      <button v-if="back" type="button" class="menu-button" aria-label="Toutes les photos" @click="emit('back')">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
      </button>
      <div class="phone-title">
        <span class="title">{{ heading }}</span>
        <span class="subtitle">
          {{ subtitle }}<template v-if="session.dirty && !readOnly"> · <span class="unsaved-text">non enregistrée</span></template>
        </span>
      </div>
      <button type="button" class="menu-button" :aria-label="readOnly ? 'Menu : la photo et les visages, exporter' : 'Menu : la photo, visages, exporter, enregistrer'" @click="menuOpen = true">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></svg>
      </button>
      <div v-if="detection" class="detecting phone-detecting" role="status">
        <span v-if="online">Détection…</span>
        <span v-else>Détection… {{ Math.round(detection.progress * 100) }} %</span>
        <progress v-if="online" aria-label="Détection en cours" />
        <progress v-else :value="detection.progress" max="1" aria-label="Avancement de la détection" />
        <button type="button" @click="detection.stop.abort()">Arrêter</button>
        <span v-if="online" class="online-note">{{ DETECTION_NOTICE }}</span>
      </div>
      <span v-else-if="exporting" class="phone-busy" role="status">Export en cours…</span>
    </header>
    <header v-else-if="readOnly">
      <div class="identity">
        <button v-if="back" type="button" class="back" @click="emit('back')">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
          Toutes les photos
        </button>
        <svg v-else aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
        <div class="heading">
          <span class="app">{{ heading }}</span>
          <span class="file">{{ subtitle }}</span>
        </div>
      </div>
      <div class="actions">
        <span v-if="!visitor.enabled" class="read-only-note">Consultation&nbsp;: rien ne peut être modifié</span>
        <span v-else class="read-only-note">Touchez un visage pour proposer un nom</span>
        <button v-if="visitor.enabled" type="button" :class="{ active: visitorUi.signalling }" :aria-pressed="visitorUi.signalling" @click="startSignal">
          {{ visitorUi.signalling ? 'Annuler le signalement' : 'Signaler un visage' }}
        </button>
        <ExportMenu :busy="exporting" @export="exportPhoto" />
      </div>
    </header>
    <header v-else-if="session.immich">
      <div class="identity">
        <button v-if="back" type="button" class="back" @click="emit('back')">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
          Toutes les photos
        </button>
        <div class="heading">
          <span class="app">{{ heading }}</span>
          <span class="file">Photo d’Immich · {{ subtitle }}</span>
        </div>
        <span v-if="session.dirty" class="unsaved">Non enregistré dans Immich</span>
      </div>
      <span v-if="preview.active" class="preview-banner">Aperçu des rangs — rien n’est encore modifié</span>
      <div v-else-if="detection" class="detecting" role="status">
        <span>Détection des visages…</span>
        <progress aria-label="Détection en cours" />
        <button type="button" @click="detection.stop.abort()">Arrêter</button>
        <span class="online-note">{{ DETECTION_NOTICE }}</span>
      </div>
      <div v-else class="actions">
        <button v-if="!back" type="button" @click="emit('home')">Accueil</button>
        <button type="button" :title="DETECTION_NOTICE" @click="detectFaces">Détecter les visages</button>
        <button type="button" :disabled="session.faces.length < 2" @click="renumber">Rangs…</button>
        <ExportMenu :busy="exporting" @export="exportPhoto" />
        <span class="separator" aria-hidden="true" />
        <button type="button" class="primary" :disabled="!session.dirty" @click="openSaveDialog">{{ immichSave }}</button>
        <a v-if="online" class="sign-out" :href="online.signOut">Se déconnecter</a>
      </div>
    </header>
    <header v-else>
      <div class="identity">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
        <span class="app">Photos de groupe</span>
        <span class="file">{{ session.file?.name }}</span>
        <span v-if="session.dirty" class="unsaved">Modifications non enregistrées</span>
      </div>
      <span v-if="preview.active" class="preview-banner">Aperçu de la renumérotation — rien n’est encore modifié</span>
      <div v-else-if="detection" class="detecting" role="status">
        <span v-if="online">Détection des visages…</span>
        <span v-else>Détection des visages… {{ Math.round(detection.progress * 100) }} %</span>
        <progress v-if="online" aria-label="Détection en cours" />
        <progress v-else :value="detection.progress" max="1" aria-label="Avancement de la détection" />
        <button type="button" @click="detection.stop.abort()">Arrêter</button>
        <span v-if="online" class="online-note">{{ DETECTION_NOTICE }}</span>
      </div>
      <div v-else class="actions">
        <button type="button" @click="emit('open')">Ouvrir…</button>
        <button type="button" :title="online ? DETECTION_NOTICE : undefined" @click="detectFaces">Détecter les visages</button>
        <button type="button" @click="addFromOtherPhoto">Ajouter les visages d’une autre photo…</button>
        <button type="button" :disabled="session.faces.length < 2" @click="renumber">Renuméroter</button>
        <ExportMenu :busy="exporting" @export="exportPhoto" />
        <span class="separator" aria-hidden="true" />
        <button type="button" class="outline" @click="saveCopy">Enregistrer une copie</button>
        <button v-if="canReplace" type="button" class="primary" :disabled="saving" @click="save">Enregistrer</button>
        <a v-if="online" class="sign-out" :href="online.signOut">Se déconnecter</a>
      </div>
    </header>
    <div class="body">
      <PhotoStage
        ref="stage" class="stage" :viewport="viewport" :selected-id="selectedId" :hover-id="listHoverId" :compact="compact"
        :read-only="readOnly" @select="select"
      />
      <template v-if="compact">
        <section v-if="selectedFace && session.immich" class="immich-sheet" @pointerdown.stop @wheel.stop>
          <ImmichFaceEditor :face="selectedFace" sheet @close="select(undefined)" @remove="onSheetRemove" />
        </section>
        <FaceSheet
          v-else-if="selectedFace" ref="sheet" :face="selectedFace" :read-only="readOnly"
          @close="select(undefined)" @save="onSheetSave" @remove="onSheetRemove"
        />
      </template>
      <RenumberPanel v-else-if="preview.active" class="panel" />
      <PhotoPanel
        v-else class="panel" :selected-id="selectedId" :detecting="!!detection" :read-only="readOnly" @pick="pick" @hover="listHoverId = $event"
        @detect="detectFaces"
      />
    </div>
    <div v-if="compact && panelOpen" class="phone-panel" role="dialog" aria-label="La photo et les visages">
      <div class="phone-panel-head">
        <span>La photo et les visages</span>
        <button type="button" class="menu-button" aria-label="Fermer" @click="panelOpen = false">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <PhotoPanel class="phone-panel-body" :selected-id="selectedId" :detecting="!!detection" :read-only="readOnly" @pick="pick" @hover="() => {}" @detect="panelOpen = false; detectFaces()" />
    </div>
    <PhoneMenu
      v-if="compact && menuOpen" :can-replace="canReplace" :sign-out="readOnly ? undefined : online?.signOut" :read-only="readOnly"
      :immich="!!session.immich" :suggest="readOnly && visitor.enabled" @close="menuOpen = false" @action="onPhoneAction"
    />
    <SaveDialog v-if="saveDialog" @close="saveDialog = false" />
  </div>
</template>

<style scoped>
.viewer { height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
header.phone { position: relative; z-index: 10; min-height: 56px; padding: 4px 4px 4px 16px; flex-wrap: nowrap; gap: 4px; }
.phone-title { display: flex; flex-direction: column; min-width: 0; flex: 1 1 0; }
.phone-title .title { font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.phone-title .subtitle { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.unsaved-text { color: var(--unnamed-ink); font-weight: 600; }
.menu-button {
  flex: 0 0 auto; width: 44px; height: 44px; border: 0; background: transparent; border-radius: 8px; color: var(--ink);
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
/* sous l'en-tête, par-dessus la photo : la zone de la photo garde sa taille */
.phone-detecting, .phone-busy {
  position: absolute; left: 0; right: 0; top: 100%; box-sizing: border-box; padding: 6px 8px 6px 16px;
  background: var(--surface); border-bottom: 1px solid var(--line); font-size: 13px;
}
.phone-detecting { flex-wrap: wrap; row-gap: 2px; }
.phone-detecting progress { flex: 1 1 auto; width: auto; }
.phone-detecting .online-note { flex-basis: 100%; }
.phone-busy { font-weight: 600; color: var(--accent-strong); }
.immich-sheet {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 6; box-sizing: border-box; max-height: 85%; overflow-y: auto;
  padding: 16px 20px calc(20px + env(safe-area-inset-bottom)); background: var(--surface); border-radius: 16px 16px 0 0;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.3);
}
.phone-panel { position: fixed; inset: 0; z-index: 25; display: flex; flex-direction: column; background: var(--surface); }
.phone-panel-head {
  flex: 0 0 auto; min-height: 56px; padding: 0 4px 0 16px; display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid var(--line); font-weight: 700; font-size: 16px;
}
.phone-panel-body { flex: 1 1 auto; min-height: 0; border-left: 0; }
.viewer.compact .body { position: relative; }
header {
  flex: 0 0 auto;
  min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex; flex-wrap: wrap; align-items: center;
  justify-content: space-between; gap: 12px; background: var(--surface); border-bottom: 1px solid var(--line);
}
.identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.logo { color: var(--accent); flex: 0 0 auto; }
.app { font-weight: 700; font-size: 16px; white-space: nowrap; }
.file { color: var(--muted); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.heading { display: flex; flex-direction: column; min-width: 0; }
.heading .file { font-size: 13px; }
.back {
  flex: 0 0 auto; height: 40px; padding: 0 12px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  display: flex; align-items: center; gap: 6px; font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.back:hover { background: var(--surface-2); }
.read-only-note { font-size: 13px; color: var(--muted); }
header.phone.with-back { padding-left: 4px; }
.unsaved { font-size: 12px; color: var(--unnamed-ink); background: var(--unnamed-soft); padding: 3px 8px; border-radius: 10px; white-space: nowrap; }
.preview-banner { font-size: 14px; font-weight: 600; color: var(--accent-strong); background: var(--accent-soft); padding: 8px 14px; border-radius: 8px; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.actions button {
  height: 40px; padding: 0 14px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.actions button:hover { background: var(--surface-2); }
.actions button.outline { border-color: var(--accent); color: var(--accent); }
.actions button.primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.actions button.primary:hover { background: var(--accent-strong); }
.actions button:disabled { opacity: 0.6; cursor: default; }
.actions button.active { border-color: #f2994a; background: #fdf0e3; }
.separator { width: 1px; height: 28px; background: var(--line); }
.sign-out { margin-left: 8px; font-size: 13px; color: var(--muted); white-space: nowrap; }
.sign-out:hover { color: var(--ink); }
.online-note { font-size: 12px; font-weight: 400; color: var(--muted); }
.detecting { display: flex; align-items: center; gap: 12px; font-size: 14px; font-weight: 600; color: var(--accent-strong); }
.detecting progress { width: 180px; accent-color: var(--accent); }
.detecting button {
  height: 40px; padding: 0 14px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; font-weight: 400; color: var(--ink); cursor: pointer;
}
.body { flex: 1 1 auto; min-height: 0; display: flex; }
.stage { flex: 1 1 auto; min-width: 0; }
.panel { flex: 0 0 340px; }
@media (max-width: 900px) {
  .body { flex-direction: column; }
  .stage { flex: 1 1 60%; }
  .panel { flex: 1 1 40%; border-left: 0; border-top: 1px solid var(--line); }
}
</style>
