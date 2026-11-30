import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
    plugins: [vue()],
    server: { host: true, port: 5174, strictPort: true },
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.ts'],
    },
});
