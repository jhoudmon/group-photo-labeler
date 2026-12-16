<script setup lang="ts">
// Consultation : la barre « N propositions prêtes · Envoyer », puis le récapitulatif avant l'envoi (d'un seul geste),
// et le remerciement. Une proposition dont le visage ou la photo n'est plus là est signalée : le visiteur la retire.
import { computed, ref } from 'vue';
import { RelayError } from '../consultation/relay';
import { session } from '../state/session';
import { sameFace } from '../domain/immichFaces';
import { areaOf, removeFromDraft, sendDraft, setAuthor, visitor, MAX_NAME, type DraftItem } from './visitor';
import { dropSignalled, visitorRelay, visitorUi } from './ui';

/** La proposition vise-t-elle encore une photo et un visage du partage ? */
const props = defineProps<{ stillThere: (item: DraftItem) => boolean }>();

const busy = ref(false);
const error = ref('');
const thanks = ref(0);
const author = ref('');
const askAuthor = ref(false);

const count = computed(() => visitor.draft.length);
const label = (n: number) => `${n} proposition${n > 1 ? 's' : ''}`;

const groups = computed(() => {
    const byPhoto = new Map<string, DraftItem[]>();
    for (const item of visitor.draft) {
        byPhoto.set(item.photo, [...(byPhoto.get(item.photo) ?? []), item]);
    }
    return [...byPhoto.values()].map(items => ({ title: items[0].photoTitle || 'Photo sans titre', items }));
});
const obsolete = computed(() => visitor.draft.filter(item => !props.stillThere(item)).length);

function open() {
    error.value = '';
    author.value = visitor.author;
    askAuthor.value = !visitor.author;
    visitorUi.recap = true;
}

function close() {
    visitorUi.recap = false;
    thanks.value = 0;
}

function what(item: DraftItem): string {
    if (!item.face) {
        return 'Visage signalé';
    }
    return `Visage ${item.number ?? '?'}${item.currentName ? ` · nom actuel : ${item.currentName}` : ' · sans nom'}`;
}

function remove(item: DraftItem) {
    removeFromDraft(item.key);
    const face = session.faces.find(f => f.suggestion?.kind === 'draft' && f.suggestion.key === item.key);
    if (face) {
        dropSignalled(face.id);
    }
    if (visitor.draft.length === 0) {
        close();
    }
}

async function send() {
    error.value = '';
    if (!author.value.trim()) {
        askAuthor.value = true;
        error.value = 'Indiquez votre nom, pour que la personne qui partage sache de qui viennent les propositions.';
        return;
    }
    if (obsolete.value > 0) {
        error.value = 'Retirez d’abord les propositions dont le visage n’est plus sur la photo.';
        return;
    }
    if (author.value.trim() !== visitor.author) {
        setAuthor(author.value);
    }
    busy.value = true;
    try {
        const sentKeys = visitor.draft.map(d => d.key);
        thanks.value = await sendDraft(visitorRelay.value!);
        // les visages signalés de la photo ouverte deviennent des propositions envoyées, figées
        for (const face of session.faces.filter(f => f.suggestion?.kind === 'draft' && sentKeys.includes(f.suggestion.key))) {
            const sent = visitor.sent.find(s => s.sorte === 'signaler' && s.photo === visitorUi.photo
                && sameFace(areaOf(s.cadre), face.area));
            if (sent) {
                face.suggestion = { kind: 'sent', key: sent.id };
                face.locked = true;
            } else {
                dropSignalled(face.id);
            }
        }
    } catch (e) {
        error.value = e instanceof RelayError ? e.message : String(e);
    } finally {
        busy.value = false;
    }
}
</script>

<template>
  <div v-if="count > 0 && !visitorUi.recap" class="bar" role="status">
    <span>{{ label(count) }} prête{{ count > 1 ? 's' : '' }}</span>
    <button type="button" class="primary" @click="open">Envoyer</button>
  </div>

  <div v-if="visitorUi.recap" class="backdrop" @click.self="close">
    <div v-if="thanks" class="dialog" role="dialog" aria-labelledby="thanks-title">
      <h2 id="thanks-title">Merci&nbsp;!</h2>
      <p>
        {{ thanks > 1 ? `Vos ${thanks} propositions ont été envoyées` : 'Votre proposition a été envoyée' }} à la personne
        qui partage ces photos. Elle les relira avant de les reporter.
      </p>
      <p class="muted">Tant qu’elle ne les a pas relues, vous pouvez encore les modifier ou les retirer depuis ce navigateur.</p>
      <div class="buttons"><span class="spacer" /><button type="button" class="primary" @click="close">Fermer</button></div>
    </div>
    <div v-else class="dialog" role="dialog" aria-labelledby="recap-title">
      <h2 id="recap-title">Envoyer {{ count > 1 ? `vos ${count} propositions` : 'votre proposition' }}</h2>
      <section v-for="group in groups" :key="group.title" class="group">
        <h3>{{ group.title }}</h3>
        <ul>
          <li v-for="item in group.items" :key="item.key" :class="{ gone: !stillThere(item) }">
            <div class="item">
              <span class="what">{{ what(item) }}</span>
              <span class="name">{{ item.name ? `« ${item.name} »` : 'Sans nom proposé' }}</span>
              <span v-if="item.comment" class="comment">{{ item.comment }}</span>
              <span v-if="!stillThere(item)" class="warning">Ce visage n’est plus sur la photo.</span>
            </div>
            <button type="button" class="link" @click="remove(item)">Retirer</button>
          </li>
        </ul>
      </section>
      <label v-if="askAuthor" class="field">
        <span>Votre nom</span>
        <input v-model="author" type="text" :maxlength="MAX_NAME" autocomplete="name">
      </label>
      <p v-else class="muted">
        Envoyées au nom de <strong>{{ visitor.author }}</strong> ·
        <button type="button" class="link" @click="askAuthor = true">changer</button>
      </p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="buttons">
        <span class="spacer" />
        <button type="button" class="secondary" @click="close">Continuer à proposer</button>
        <button type="button" class="primary" :disabled="busy" @click="send">{{ busy ? 'Envoi…' : 'Envoyer' }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.bar {
  position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 15; display: flex; align-items: center;
  gap: 14px; padding: 8px 8px 8px 18px; border-radius: 28px; background: var(--ink); color: #fff; font-size: 14px;
  font-weight: 600; box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35); white-space: nowrap;
}
@media (max-width: 700px) {
  .bar { top: 64px; bottom: auto; }
}
.backdrop {
  position: fixed; inset: 0; z-index: 40; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center;
  justify-content: center; padding: 16px;
}
.dialog {
  width: min(520px, 100%); max-height: calc(100dvh - 32px); overflow-y: auto; box-sizing: border-box; background: var(--surface);
  border-radius: 12px; padding: 22px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
}
h2 { margin: 0; font-size: 18px; }
h3 { margin: 0 0 4px; font-size: 14px; }
p { margin: 0; font-size: 14px; line-height: 1.5; }
.muted { color: var(--muted); font-size: 13px; }
ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
li { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; }
li.gone { border-color: var(--danger); }
.item { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 13px; }
.what { color: var(--muted); }
.name { font-weight: 600; font-size: 14px; overflow-wrap: anywhere; }
.comment { white-space: pre-wrap; overflow-wrap: anywhere; }
.warning { color: var(--danger); font-weight: 600; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; }
.field input { font: inherit; font-size: 15px; font-weight: 400; padding: 9px 10px; border: 1px solid var(--line-strong); border-radius: 8px; }
.error { color: var(--danger); font-size: 13px; }
.buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.spacer { flex: 1 1 auto; }
.link { border: 0; background: none; padding: 0; font: inherit; font-size: 13px; text-decoration: underline; cursor: pointer; color: inherit; flex: 0 0 auto; }
.primary, .secondary { height: 42px; padding: 0 16px; border-radius: 8px; font: inherit; font-size: 14px; cursor: pointer; }
.bar .primary { height: 36px; border-radius: 18px; }
.primary { border: 0; background: var(--accent); color: #fff; font-weight: 600; }
.primary:hover { background: var(--accent-strong); }
.secondary { border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); }
button:disabled { opacity: 0.6; cursor: default; }
</style>
