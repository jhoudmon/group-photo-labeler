<script setup lang="ts">
// Panneau de l'aperçu de la renumérotation : avertissement, récapitulatif des rangs, Annuler / Appliquer
import { applyRenumber, cancelRenumber, focusRow, preview, recomputeRows, rowSummaries } from '../state/renumber';
import { session } from '../state/session';
</script>

<template>
  <aside class="panel">
    <div class="intro">
      <h2>{{ session.immich ? 'Rangs' : 'Renuméroter' }}</h2>
      <p>Les visages sont numérotés rang par rang, de haut en bas, puis de gauche à droite. Vérifiez chaque rang avant d’appliquer.</p>
      <p v-if="session.immich">Les rangs corrigés sont gardés par l’outil à l’enregistrement ; les numéros les suivent à chaque ouverture.</p>
    </div>
    <div v-if="!session.immich" class="warning">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z" /><path d="M12 10v5" /><path d="M12 18v.5" /></svg>
      <p>Les numéros déjà communiqués (photo numérotée envoyée) ne correspondront plus.</p>
    </div>
    <div class="rows">
      <button
        v-for="r in rowSummaries" :key="r.row" type="button" :aria-pressed="preview.focusRow === r.row"
        @click="focusRow(r.row)"
      >
        <span class="swatch" :style="{ background: r.color }">R{{ r.row }}</span>
        <span class="label">Rang {{ r.row }}</span>
        <span class="detail">{{ r.count }} visage{{ r.count > 1 ? 's' : '' }} · n° {{ r.from }} à {{ r.to }}</span>
      </button>
      <span class="help">Cliquez un rang pour le mettre en avant ; recliquez pour tout afficher.</span>
    </div>
    <div class="recompute">
      <p>Les rangs déjà corrigés sont gardés ; seuls les visages sans rang sont placés par le calcul.</p>
      <button type="button" @click="recomputeRows">Recalculer les rangs</button>
    </div>
    <div class="actions">
      <button type="button" @click="cancelRenumber">Annuler</button>
      <button type="button" class="primary" @click="applyRenumber">Appliquer</button>
    </div>
  </aside>
</template>

<style scoped>
.panel {
  box-sizing: border-box; height: 100%; overflow-y: auto; background: var(--surface); border-left: 1px solid var(--line);
  padding: 24px; display: flex; flex-direction: column; gap: 22px;
}
.intro { display: flex; flex-direction: column; gap: 8px; }
h2 { margin: 0; font-size: 20px; }
p { margin: 0; font-size: 14px; line-height: 1.55; color: var(--ink-2); }
.warning { display: flex; gap: 10px; align-items: flex-start; background: var(--unnamed-soft); color: #5c3300; border-radius: 10px; padding: 12px 14px; }
.warning svg { flex: 0 0 auto; margin-top: 1px; }
.warning p { font-size: 13px; line-height: 1.5; color: inherit; }
.rows { display: flex; flex-direction: column; gap: 2px; }
.rows button {
  display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 8px; border: 0; border-radius: 8px;
  background: transparent; text-align: left; font: inherit; cursor: pointer; color: var(--ink);
}
.rows button:hover { background: var(--surface-2); }
.rows button[aria-pressed='true'] { background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
.swatch {
  flex: 0 0 auto; min-width: 34px; height: 24px; padding: 0 4px; box-sizing: border-box; border-radius: 12px;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.15);
}
.label { flex: 1 1 auto; font-size: 14px; font-weight: 600; white-space: nowrap; }
.detail { font-size: 13px; color: var(--muted); white-space: nowrap; }
.help { font-size: 12px; color: var(--muted); padding: 6px 4px 0; }
.recompute { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.recompute p { font-size: 13px; color: var(--muted); }
.recompute button {
  height: 40px; padding: 0 14px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.actions { margin-top: auto; display: flex; gap: 10px; justify-content: flex-end; }
.actions button {
  height: 44px; padding: 0 18px; border: 1px solid var(--line-strong); background: var(--surface); border-radius: 8px;
  font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
}
.actions button.primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
</style>
