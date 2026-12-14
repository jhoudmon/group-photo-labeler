<script setup lang="ts">
// Messages brefs en bas de l'écran
import { dismiss, notices } from './notices';
</script>

<template>
  <div class="notices" aria-live="polite">
    <div v-for="n in notices" :key="n.id" class="notice" :class="n.kind" role="status">
      <span>{{ n.text }}</span>
      <button type="button" aria-label="Fermer" @click="dismiss(n.id)">×</button>
    </div>
  </div>
</template>

<style scoped>
.notices { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; z-index: 30; max-width: calc(100vw - 32px); }
.notice { display: flex; align-items: center; gap: 12px; padding: 10px 10px 10px 16px; border-radius: 10px; background: var(--ink); color: #fff; font-size: 14px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3); }
.notice.error { background: var(--danger); }
.notice button { width: 32px; height: 32px; border: 0; background: transparent; color: inherit; font-size: 20px; cursor: pointer; border-radius: 6px; }
</style>
