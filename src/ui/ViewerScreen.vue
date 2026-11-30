<script setup lang="ts">
// Visionneuse : barre d'actions, photo, panneau de la photo et des visages
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { displayMetadata, markSaved, mergeFrom, savedBytes, session } from '../state/session';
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

const emit = defineEmits<{ open: [] }>();

const viewport = createViewport();
const stage = ref<InstanceType<typeof PhotoStage>>();
const selectedId = ref<number>();
const listHoverId = ref<number>();
const saving = ref(false);
const exporting = ref(false);
/** Détection en cours : avancement de 0 à 1, et de quoi l'arrêter */
const detection = ref<{ progress: number; stop: AbortController }>();

const canReplace = computed(() => !!session.file?.handle);

function pick(id: number) {
    stage.value?.applyEditor();
    selectedId.value = id;
    const face = session.faces.find(f => f.id === id);
    if (face) {
        viewport.centerOn(face.area.x, face.area.y, face.area.h);
    }
}

function prepare(): Uint8Array | undefined {
    stage.value?.applyEditor();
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
    stage.value?.applyEditor();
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
    stage.value?.applyEditor();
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
            faces: session.faces.map(f => ({ area: f.area, name: f.name, number: f.number, row: f.row })),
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
    stage.value?.applyEditor();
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
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !preview.active) {
        event.preventDefault();
        if (canReplace.value) {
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
  <div class="viewer">
    <header>
      <div class="identity">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="logo"><rect x="3" y="4" width="18" height="16" rx="2" /><rect x="7" y="8" width="4" height="5" rx="1" /><rect x="13" y="8" width="4" height="5" rx="1" /></svg>
        <span class="app">Photos de groupe</span>
        <span class="file">{{ session.file?.name }}</span>
        <span v-if="session.dirty" class="unsaved">Modifications non enregistrées</span>
      </div>
      <span v-if="preview.active" class="preview-banner">Aperçu de la renumérotation — rien n’est encore modifié</span>
      <div v-else-if="detection" class="detecting" role="status">
        <span>Détection des visages… {{ Math.round(detection.progress * 100) }} %</span>
        <progress :value="detection.progress" max="1" aria-label="Avancement de la détection" />
        <button type="button" @click="detection.stop.abort()">Arrêter</button>
      </div>
      <div v-else class="actions">
        <button type="button" @click="emit('open')">Ouvrir…</button>
        <button type="button" @click="detectFaces">Détecter les visages</button>
        <button type="button" @click="addFromOtherPhoto">Ajouter les visages d’une autre photo…</button>
        <button type="button" :disabled="session.faces.length < 2" @click="renumber">Renuméroter</button>
        <ExportMenu :busy="exporting" @export="exportPhoto" />
        <span class="separator" aria-hidden="true" />
        <button type="button" class="outline" @click="saveCopy">Enregistrer une copie</button>
        <button v-if="canReplace" type="button" class="primary" :disabled="saving" @click="save">Enregistrer</button>
      </div>
    </header>
    <div class="body">
      <PhotoStage
        ref="stage" class="stage" :viewport="viewport" :selected-id="selectedId" :hover-id="listHoverId"
        @select="selectedId = $event"
      />
      <RenumberPanel v-if="preview.active" class="panel" />
      <PhotoPanel
        v-else class="panel" :selected-id="selectedId" :detecting="!!detection" @pick="pick" @hover="listHoverId = $event"
        @detect="detectFaces"
      />
    </div>
  </div>
</template>

<style scoped>
.viewer { height: 100vh; height: 100dvh; display: flex; flex-direction: column; }
header {
  flex: 0 0 auto;
  min-height: 64px; box-sizing: border-box; padding: 10px 20px; display: flex; flex-wrap: wrap; align-items: center;
  justify-content: space-between; gap: 12px; background: var(--surface); border-bottom: 1px solid var(--line);
}
.identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
.logo { color: var(--accent); flex: 0 0 auto; }
.app { font-weight: 700; font-size: 16px; white-space: nowrap; }
.file { color: var(--muted); font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
.separator { width: 1px; height: 28px; background: var(--line); }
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
