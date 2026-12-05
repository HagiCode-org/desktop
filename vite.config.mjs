import { defineConfig, lazyPlugins } from 'vite-plus'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEV_SERVER_HOST = '127.0.0.1'
const DEV_SERVER_PORT = 36598

export default defineConfig(() => {
  return {
    fmt: {
      semi: false,
      singleQuote: true,
      printWidth: 200,
      ignorePatterns: ['**/*.md', '**/*.json', '**/*.toml', '**/*.jsonc', '**/*.html', '**/*.yaml', '**/*.yml', 'pnpm-lock.yaml', 'src/shared/generated/**'],
    },
    lint: {
      jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
      rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
      options: { typeAware: true },
    },
    plugins: lazyPlugins(() => [react(), tailwindcss()]),
    envDir: __dirname,
    base: './',
    root: path.resolve(__dirname, './src/renderer'),
    publicDir: path.resolve(__dirname, './src/renderer/public'),
    resolve: {
      alias: {
        '@types': path.resolve(__dirname, './src/types'),
        '@types/*': path.resolve(__dirname, './src/types/*'),
        '@types/agent-cli': path.resolve(__dirname, './src/types/agent-cli.ts'),
        '@': path.resolve(__dirname, './src/renderer'),
        '@/*': path.resolve(__dirname, './src/renderer/*'),
        '@assets': path.resolve(__dirname, './src/renderer/assets'),
        '@assets/*': path.resolve(__dirname, './src/renderer/assets/*'),
      },
    },
    assetsInclude: ['**/*.png', '**/*.jpg', '**/*.jpeg', '**/*.gif', '**/*.svg', '**/*.webp'],
    build: {
      outDir: path.resolve(__dirname, 'dist/renderer'),
      emptyOutDir: true,
      assetsDir: 'assets',
    },
    server: {
      host: DEV_SERVER_HOST,
      port: DEV_SERVER_PORT,
      strictPort: true,
    },
  }
})
