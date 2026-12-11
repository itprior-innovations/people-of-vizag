import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// The app resolves '@/' through tsconfig; vitest does not read tsconfig paths, so the same
// alias is declared here. Without it any test that imports a module touching layout.ts fails
// to resolve, which is why the geometry guards could not be tested before.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
})
