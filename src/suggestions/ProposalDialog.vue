<script setup lang="ts">
// Consultation : proposer un nom pour un visage (ou un autre nom), nommer un visage signalé, ou changer une proposition
// déjà envoyée et encore en attente. Le nom du visiteur est demandé à sa première proposition, puis retenu.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { session } from '../state/session';
import { RelayError } from '../consultation/relay';
import {
    addToDraft, changeDraft, changeSent, MAX_COMMENT, MAX_NAME, removeFromDraft, setAuthor, visitor, withdrawSent,
} from './visitor';
import { dropSignalled, visitorRelay, visitorUi } from './ui';

const request = computed(() => visitorUi.dialog!);
const draft = computed(() => (request.value.kind === 'sent' ? undefined : request.value.draft));

const name = ref('');
const comment = ref('');
const author = ref(visitor.author);
const askAuthor = ref(!visitor.author);
const error = ref('');
const busy = ref(false);
const nameField = ref<HTMLInputElement>();

onMounted(async () => {
    const r = request.value;
    if (r.kind === 'sent') {
        name.value = r.sent.nom;
        comment.value = r.sent.commentaire;
    } else if (r.draft) {
        name.value = r.draft.name;
        comment.value = r.draft.comment;
    }
    window.addEventListener('keydown', onKey);
    await nextTick();
    nameField.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        close();
    }
}

const title = computed(() => {
    const r = request.value;
    if (r.kind === 'sent') {
        return 'Votre proposition';
    }
    if (r.kind === 'signal') {
        return 'Visage signalé';
    }
    return r.currentName ? 'Proposer un autre nom' : 'Proposer un nom';
});

const subtitle = computed(() => {
    const r = request.value;
    if (r.kind === 'sent') {
        return `${r.label} · en attente de relecture`;
    }
    if (r.kind === 'signal') {
        return 'Qui est-ce ? Le nom est facultatif : signaler le visage aide déjà.';
    }
    return r.currentName ? `Visage ${r.number} · nom actuel : ${r.currentName}` : `Visage ${r.number} · sans nom`;
});

/** Un visage signalé peut rester sans nom ; une proposition de nom, non */
const nameRequired = computed(() => {
    const r = request.value;
    return r.kind === 'face' || (r.kind === 'sent' && r.sent.sorte !== 'signaler');
});

function close() {
    visitorUi.dialog = undefined;
}

function check(): boolean {
    error.value = '';
    if (nameRequired.value && !name.value.trim()) {
        error.value = 'Indiquez le nom que vous proposez.';
        return false;
    }
    if (request.value.kind !== 'sent' && !author.value.trim()) {
        askAuthor.value = true;
        error.value = 'Indiquez votre nom, pour que la personne qui partage sache de qui vient la proposition.';
        return false;
    }
    return true;
}

async function save() {
    if (!check()) {
        return;
    }
    const r = request.value;
    if (r.kind !== 'sent' && author.value.trim() !== visitor.author) {
        setAuthor(author.value);
    }
    if (r.kind === 'sent') {
        busy.value = true;
        try {
            await changeSent(visitorRelay.value!, r.sent.id, name.value.trim(), comment.value.trim());
            close();
        } catch (e) {
            error.value = e instanceof RelayError ? e.message : String(e);
        } finally {
            busy.value = false;
        }
        return;
    }
    if (r.draft) {
        changeDraft(r.draft.key, { name: name.value.trim(), comment: comment.value.trim() });
    } else if (r.kind === 'face') {
        addToDraft({
            photo: visitorUi.photo, ...(r.face ? { face: r.face } : { area: r.area }), name: name.value.trim(),
            comment: comment.value.trim(), photoTitle: visitorUi.photoTitle, number: r.number, currentName: r.currentName,
        });
    } else {
        const face = session.faces.find(f => f.id === r.sessionFace);
        if (face) {
            const added = addToDraft({
                photo: visitorUi.photo, area: { ...face.area }, name: name.value.trim(), comment: comment.value.trim(),
                photoTitle: visitorUi.photoTitle,
            });
            face.suggestion = { kind: 'draft', key: added.key };
        }
    }
    close();
}

async function remove() {
    const r = request.value;
    if (r.kind === 'sent') {
        busy.value = true;
        try {
            await withdrawSent(visitorRelay.value!, r.sent.id);
            const face = session.faces.find(f => f.suggestion?.kind === 'sent' && f.suggestion.key === r.sent.id);
            if (face) {
                dropSignalled(face.id);
            }
            close();
        } catch (e) {
            error.value = e instanceof RelayError ? e.message : String(e);
        } finally {
            busy.value = false;
        }
        return;
    }
    if (r.draft) {
        removeFromDraft(r.draft.key);
        const face = session.faces.find(f => f.suggestion?.kind === 'draft' && f.suggestion.key === r.draft!.key);
        if (face) {
            dropSignalled(face.id);
        }
    }
    close();
}
</script>

<template>
  <div class="backdrop" @click.self="close">
    <form class="dialog" role="dialog" aria-labelledby="proposal-title" @submit.prevent="save">
      <h2 id="proposal-title">{{ title }}</h2>
      <p class="subtitle">{{ subtitle }}</p>

      <label class="field">
        <span>Nom proposé<template v-if="!nameRequired"> (facultatif)</template></span>
        <input
          ref="nameField" v-model="name" type="text" :maxlength="MAX_NAME" autocomplete="off"
          placeholder="Prénom et nom ; nom de naissance si vous le connaissez"
        >
      </label>
      <label class="field">
        <span>Commentaire (facultatif)</span>
        <textarea v-model="comment" rows="3" :maxlength="MAX_COMMENT" placeholder="Ce qui peut aider : lien de parenté, nom d’épouse, date, lieu…" />
      </label>

      <template v-if="request.kind !== 'sent'">
        <label v-if="askAuthor" class="field">
          <span>Votre nom</span>
          <input v-model="author" type="text" :maxlength="MAX_NAME" autocomplete="name">
          <small>Pour que la personne qui partage sache de qui vient la proposition. Ce navigateur le retient.</small>
        </label>
        <p v-else class="author">
          Vous proposez en tant que <strong>{{ visitor.author }}</strong> ·
          <button type="button" class="link" @click="askAuthor = true">changer</button>
        </p>
      </template>

      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <div class="buttons">
        <button v-if="request.kind === 'sent'" type="button" class="danger-link" :disabled="busy" @click="remove">Retirer ma proposition</button>
        <button v-else-if="draft" type="button" class="danger-link" @click="remove">Retirer de mes propositions</button>
        <span class="spacer" />
        <button type="button" class="secondary" @click="close">Annuler</button>
        <button type="submit" class="primary" :disabled="busy">
          {{ request.kind === 'sent' ? 'Enregistrer la modification' : draft ? 'Enregistrer' : 'Ajouter à mes propositions' }}
        </button>
      </div>
      <p v-if="request.kind !== 'sent' && !draft" class="note">Rien n’est envoyé tant que vous n’appuyez pas sur «&nbsp;Envoyer&nbsp;».</p>
    </form>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed; inset: 0; z-index: 40; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center;
  justify-content: center; padding: 16px;
}
.dialog {
  width: min(460px, 100%); max-height: calc(100dvh - 32px); overflow-y: auto; box-sizing: border-box; background: var(--surface);
  border-radius: 12px; padding: 22px 22px 18px; display: flex; flex-direction: column; gap: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
}
h2 { margin: 0; font-size: 18px; }
.subtitle { margin: -6px 0 0; font-size: 13px; color: var(--muted); }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
.field input, .field textarea {
  font: inherit; font-size: 15px; font-weight: 400; padding: 9px 10px; border: 1px solid var(--line-strong); border-radius: 8px;
  background: var(--surface); color: var(--ink); resize: vertical;
}
.field small { font-weight: 400; color: var(--muted); font-size: 12px; }
.author { margin: 0; font-size: 13px; color: var(--muted); }
.link, .danger-link { border: 0; background: none; padding: 0; font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; color: inherit; }
.danger-link { color: var(--danger); }
.error { margin: 0; font-size: 13px; color: var(--danger); }
.buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.spacer { flex: 1 1 auto; }
.primary, .secondary { height: 42px; padding: 0 16px; border-radius: 8px; font: inherit; font-size: 14px; cursor: pointer; }
.primary { border: 0; background: var(--accent); color: #fff; font-weight: 600; }
.primary:hover { background: var(--accent-strong); }
.secondary { border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); }
button:disabled { opacity: 0.6; cursor: default; }
.note { margin: 0; font-size: 12px; color: var(--muted); }
</style>
