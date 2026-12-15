<script setup lang="ts">
// Fabrication d'un lien de consultation (outil en ligne) : on colle le lien de partage d'Immich, l'outil le vérifie
// par le relais (lien reconnu et valable, mot de passe, téléchargement permis, photos qui ont des visages) et donne le
// lien à envoyer. Le mot de passe sert à la vérification seulement : il n'est jamais mis dans le lien.
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { CONSULTATION_PAGE, Relay, RelayError, linkFragment, type ShareDetails } from './relay';
import { longDay, shareTitle } from './summary';

const props = defineProps<{ relay: string; canComplete?: boolean }>();
const emit = defineEmits<{ close: []; complete: [link: string, token?: string] }>();

type Step = 'start' | 'password' | 'ok';

const step = ref<Step>('start');
const link = ref('');
const password = ref('');
const error = ref<{ title: string; text?: string }>();
const checking = ref(false);
const progress = ref('');
const result = ref<{ details: ShareDetails; named: number; url: string }>();
const copied = ref(false);
const linkInput = ref<HTMLInputElement>();
const passwordInput = ref<HTMLInputElement>();
/** Jeton du partage protégé, une fois le mot de passe vérifié : « Compléter les visages » le reprend */
const token = ref<string>();

const MESSAGES: Partial<Record<RelayError['code'], { title: string; text?: string }>> = {
    'pas-un-lien': { title: 'Ce n’est pas un lien de partage de vos photos.', text: 'Copiez le lien que donne Immich quand vous partagez un album ou des photos.' },
    'lien-expire': { title: 'Ce lien Immich n’est plus valable.', text: 'Il a expiré ou a été supprimé : partagez à nouveau dans Immich.' },
    'mot-de-passe-faux': { title: 'Mot de passe incorrect.' },
    'trop-de-photos': { title: 'Ce partage compte plus de 2 000 photos.', text: 'Partagez un album plus petit.' },
    'trop-d-essais': { title: 'Trop d’essais. Réessayez dans une minute.' },
};

function reset() {
    error.value = undefined;
    result.value = undefined;
    copied.value = false;
    if (step.value === 'ok') {
        step.value = 'start';
    }
}

async function check() {
    if (!link.value.trim() || checking.value) {
        return;
    }
    error.value = undefined;
    checking.value = true;
    progress.value = '';
    try {
        let relay = new Relay(props.relay, { lien: link.value.trim() });
        token.value = undefined;
        if (step.value === 'password') {
            token.value = await relay.signIn(password.value);
            relay = relay.withToken(token.value);
        }
        const details = await relay.details();
        if (!details.telechargement) {
            error.value = {
                title: 'Dans Immich, autorisez le téléchargement pour ce partage.',
                text: 'Sans lui, les noms enregistrés dans les photos ne peuvent pas être lus. Puis vérifiez à nouveau.',
            };
            return;
        }
        const named = await relay.photosWithFaces(details.photos, (done, total) => (progress.value = `Lecture des photos… ${done} sur ${total}`));
        if (named.length === 0) {
            error.value = {
                title: details.photos.length > 1 ? 'Aucune photo de ce partage n’a de visages.' : 'Cette photo n’a pas de visages.',
                text: 'Ni Immich ni l’outil n’y ont trouvé de visages. Choisissez une photo de groupe, puis vérifiez à nouveau.',
            };
            return;
        }
        result.value = {
            details,
            named: named.length,
            url: `${window.location.origin}${CONSULTATION_PAGE}#${linkFragment(details.partage)}`,
        };
        step.value = 'ok';
    } catch (failure) {
        if (failure instanceof RelayError && failure.code === 'mot-de-passe') {
            step.value = 'password';
            password.value = '';
            await nextTick();
            passwordInput.value?.focus();
        } else if (failure instanceof RelayError && MESSAGES[failure.code]) {
            error.value = MESSAGES[failure.code];
        } else {
            error.value = { title: 'Les photos ne sont pas disponibles pour le moment.', text: 'Réessayez plus tard.' };
        }
    } finally {
        checking.value = false;
        progress.value = '';
    }
}

function onLinkInput() {
    // un autre lien : on repart de zéro (mot de passe compris)
    step.value = 'start';
    password.value = '';
    reset();
}

/** Ce que la vérification dit du partage */
function summary(found: { details: ShareDetails; named: number }): string[] {
    const { details, named } = found;
    const total = details.photos.length;
    const lines = [
        named === total
            ? `${named} photo${named > 1 ? 's' : ''} avec des visages.`
            : `${named} photo${named > 1 ? 's' : ''} avec des visages, sur ${total} photos (les autres ne s’afficheront pas).`,
    ];
    if (details.protege) {
        lines.push('Protégé par mot de passe : transmettez-le à part.');
    }
    lines.push(details.expiration
        ? `Le partage Immich expire le ${longDay(details.expiration)} : le lien de consultation aussi.`
        : 'Le partage Immich n’expire pas : le lien de consultation marchera tant qu’il existe.');
    return lines;
}

async function copy() {
    if (!result.value) {
        return;
    }
    try {
        await navigator.clipboard.writeText(result.value.url);
        copied.value = true;
    } catch {
        // presse-papiers refusé : le lien est sélectionné, à copier à la main
        const input = document.getElementById('lien-consultation') as HTMLInputElement | null;
        input?.select();
    }
}

function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
        emit('close');
    }
}

onMounted(async () => {
    window.addEventListener('keydown', onKey);
    await nextTick();
    linkInput.value?.focus();
});
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="backdrop" @click.self="emit('close')">
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="titre-lien">
      <div class="head">
        <h2 id="titre-lien">Lien de consultation</h2>
        <button type="button" class="icon" aria-label="Fermer" @click="emit('close')">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </div>
      <form class="body" @submit.prevent="check">
        <label for="lien-immich">Lien de partage Immich</label>
        <input
          id="lien-immich" ref="linkInput" v-model="link" type="url" autocomplete="off" spellcheck="false"
          placeholder="https://…/share/…" :aria-invalid="!!error && step === 'start'" @input="onLinkInput"
        >
        <p v-if="step === 'start' && !error" class="help">
          Dans Immich, partagez l’album ou les photos (expiration, mot de passe si vous voulez, téléchargement autorisé),
          copiez le lien et collez-le ici.
        </p>

        <template v-if="step === 'password'">
          <p class="warning">
            Ce lien est protégé par un mot de passe. Tapez-le pour vérifier les photos : il ne sera pas mis dans le lien de
            consultation.
          </p>
          <label for="mot-de-passe-partage">Mot de passe du partage</label>
          <input id="mot-de-passe-partage" ref="passwordInput" v-model="password" type="password" autocomplete="off">
        </template>

        <div v-if="error" class="error" role="alert">
          <strong>{{ error.title }}</strong>
          <span v-if="error.text">{{ error.text }}</span>
        </div>

        <div v-if="step !== 'ok'" class="buttons">
          <span v-if="progress" class="progress" role="status">{{ progress }}</span>
          <span v-else-if="checking" class="progress" role="status">Vérification…</span>
          <button type="submit" class="primary" :disabled="checking || !link.trim() || (step === 'password' && !password)">
            {{ error ? 'Vérifier à nouveau' : 'Vérifier' }}
          </button>
        </div>

        <template v-if="step === 'ok' && result">
          <div class="success">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
            <div>
              <strong>{{ result.details.type === 'album' ? `Album « ${shareTitle(result.details)} »` : 'Photos partagées' }}</strong>
              <span v-for="line in summary(result)" :key="line">{{ line }}</span>
            </div>
          </div>
          <label for="lien-consultation">Lien à envoyer</label>
          <div class="copy">
            <input id="lien-consultation" :value="result.url" type="text" readonly @focus="($event.target as HTMLInputElement).select()">
            <button type="button" class="primary" @click="copy">{{ copied ? 'Copié' : 'Copier' }}</button>
          </div>
          <button v-if="canComplete" type="button" class="complete" @click="emit('complete', link.trim(), token)">
            Compléter les visages de ces photos
          </button>
          <div class="buttons spread">
            <a :href="result.url" target="_blank" rel="noopener noreferrer">Ouvrir comme un visiteur</a>
            <button type="button" class="secondary" @click="emit('close')">Fermer</button>
          </div>
        </template>
      </form>
    </div>
  </div>
</template>

<style scoped>
.backdrop { position: fixed; inset: 0; z-index: 20; background: rgba(20, 18, 16, 0.5); display: flex; align-items: center; justify-content: center; padding: 16px; }
.dialog { width: 100%; max-width: 600px; max-height: 100%; overflow-y: auto; background: var(--surface); border-radius: 16px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3); }
.head { display: flex; align-items: center; padding: 12px 12px 12px 24px; border-bottom: 1px solid var(--line); }
h2 { margin: 0; flex: 1 1 auto; font-size: 18px; }
.icon { width: 44px; height: 44px; border: 0; background: transparent; border-radius: 8px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--ink); }
.body { padding: 20px 24px 24px; display: flex; flex-direction: column; gap: 10px; }
label { font-size: 14px; font-weight: 600; color: var(--ink-2); margin-top: 6px; }
input {
  height: 44px; box-sizing: border-box; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px;
  font: inherit; font-size: 15px; color: var(--ink); background: var(--surface); min-width: 0;
}
input:focus { outline: 2px solid var(--accent); outline-offset: -1px; border-color: var(--accent); }
input[aria-invalid='true'] { border-color: var(--danger); }
input[readonly] { background: var(--surface-2); }
.help { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
.warning { margin: 6px 0 0; padding: 12px 14px; border-radius: 10px; background: var(--selected-soft); color: #5c3300; font-size: 14px; line-height: 1.5; }
.error { margin-top: 6px; padding: 12px 14px; border-radius: 10px; background: #fbeae6; color: #7a2716; display: flex; flex-direction: column; gap: 4px; font-size: 14px; line-height: 1.5; }
.success { margin-top: 6px; padding: 14px 16px; border-radius: 10px; background: var(--accent-soft); color: var(--accent-ink); display: flex; gap: 12px; font-size: 14px; line-height: 1.5; }
.success svg { flex: 0 0 auto; color: var(--accent); }
.success div { display: flex; flex-direction: column; gap: 4px; }
.copy { display: flex; gap: 8px; }
.copy input { flex: 1 1 auto; }
.buttons { display: flex; align-items: center; justify-content: flex-end; gap: 12px; margin-top: 10px; }
.buttons.spread { justify-content: space-between; }
.buttons a { font-size: 14px; color: var(--accent); }
.progress { font-size: 13px; color: var(--muted); margin-right: auto; }
.primary, .secondary { height: 44px; padding: 0 20px; border-radius: 10px; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.primary { border: 0; background: var(--accent); color: #fff; }
.primary:hover:not(:disabled) { background: var(--accent-strong); }
.primary:disabled { opacity: 0.6; cursor: default; }
.complete { align-self: flex-start; margin-top: 4px; padding: 0; border: 0; background: transparent; font: inherit; font-size: 14px; font-weight: 600; color: var(--accent); cursor: pointer; text-decoration: underline; }
.secondary { border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); font-weight: 400; }
</style>
