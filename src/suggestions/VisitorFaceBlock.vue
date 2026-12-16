<script setup lang="ts">
// Consultation : sous le nom du visage touché, ce que le visiteur peut proposer, et ses propositions sur ce visage
// (dans son brouillon, ou envoyées et en attente). Visage signalé par lui : ajuster le cadre, continuer, ou abandonner.
import { computed } from 'vue';
import type { EditFace } from '../state/session';
import { draftFor, sentFor, visitor } from './visitor';
import { dropSignalled, signalledDraft, signalledSent, visitorUi } from './ui';

const props = defineProps<{ face: EditFace }>();
const emit = defineEmits<{ close: [] }>();

const draft = computed(() => (props.face.suggestion ? signalledDraft(props.face)
    : draftFor(visitorUi.photo, props.face)));
const sent = computed(() => {
    if (props.face.suggestion) {
        const one = signalledSent(props.face);
        return one ? [one] : [];
    }
    return sentFor(visitorUi.photo, props.face);
});

function propose() {
    if (props.face.suggestion) {
        visitorUi.dialog = { kind: 'signal', sessionFace: props.face.id, draft: draft.value };
        return;
    }
    visitorUi.dialog = {
        kind: 'face', face: props.face.immichId, area: { ...props.face.area }, number: props.face.number,
        currentName: props.face.name, draft: draft.value,
    };
}

function changeSent(index: number) {
    const item = sent.value[index];
    const label = props.face.suggestion ? 'Visage signalé' : `Visage ${props.face.number}`;
    visitorUi.dialog = { kind: 'sent', sent: item, label };
}

function abandon() {
    dropSignalled(props.face.id);
    emit('close');
}

const quoted = (name: string) => (name.trim() ? `« ${name.trim()} »` : 'sans nom');
</script>

<template>
  <div class="suggest" @pointerdown.stop>
    <template v-if="face.suggestion?.kind === 'new'">
      <p class="help">Visage signalé. Ajustez le cadre si besoin&nbsp;: glissez-le, ou tirez ses coins.</p>
      <div class="buttons">
        <button type="button" class="primary" @click="propose">Ce cadre convient · Continuer</button>
        <button type="button" class="secondary" @click="abandon">Annuler</button>
      </div>
    </template>
    <template v-else>
      <div v-if="draft" class="mine draft">
        <span>Dans vos propositions&nbsp;: <strong>{{ quoted(draft.name) }}</strong></span>
        <button type="button" class="link" @click="propose">Modifier</button>
      </div>
      <div v-for="(item, i) in sent" :key="item.id" class="mine sent">
        <span>Votre proposition&nbsp;: <strong>{{ quoted(item.nom) }}</strong>, en attente</span>
        <button type="button" class="link" @click="changeSent(i)">Modifier</button>
      </div>
      <button v-if="!draft && sent.length === 0 && !face.suggestion" type="button" :class="face.name ? 'secondary' : 'primary'" @click="propose">
        {{ face.name ? 'Proposer un autre nom' : 'Proposer un nom' }}
      </button>
      <p v-if="face.suggestion?.kind === 'draft'" class="help">Le cadre se déplace encore, et ses coins se tirent.</p>
    </template>
    <p v-if="visitor.draft.length === 0 && !draft && sent.length === 0 && face.suggestion?.kind !== 'new'" class="help">
      Rien n’est envoyé tant que vous n’appuyez pas sur «&nbsp;Envoyer&nbsp;».
    </p>
  </div>
</template>

<style scoped>
.suggest { display: flex; flex-direction: column; gap: 8px; }
.help { margin: 0; font-size: 12px; color: var(--muted); line-height: 1.4; }
.mine {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 10px; border-radius: 8px;
  font-size: 13px; line-height: 1.4;
}
.mine.draft { background: #e7f4ea; color: #1f5130; }
.mine.sent { background: var(--unnamed-soft); color: var(--unnamed-ink); }
.mine strong { font-weight: 600; overflow-wrap: anywhere; }
.buttons { display: flex; gap: 8px; flex-wrap: wrap; }
.primary, .secondary {
  min-height: 40px; padding: 0 14px; border-radius: 8px; font: inherit; font-size: 14px; cursor: pointer;
}
.primary { border: 0; background: var(--accent); color: #fff; font-weight: 600; }
.primary:hover { background: var(--accent-strong); }
.secondary { border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); }
.link { border: 0; background: none; padding: 0; font: inherit; font-size: 13px; color: inherit; text-decoration: underline; cursor: pointer; flex: 0 0 auto; }
</style>
