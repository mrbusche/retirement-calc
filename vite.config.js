import { defineConfig, lazyPlugins } from 'vite-plus';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
    base: './',
    lint: {
        jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
        rules: { 'vite-plus/prefer-vite-plus-imports': 'error' }
    },
    fmt: {
        printWidth: 140,
        tabWidth: 2,
        useTabs: false,
        semi: true,
        singleQuote: true,
        trailingComma: 'all',
        sortImports: true,
        sortTailwindcss: true,
        sortPackageJson: true
    },
    plugins: lazyPlugins(() => [tailwindcss()])
});
