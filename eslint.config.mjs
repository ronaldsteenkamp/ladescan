// ESLint voor app, Worker en scripts.
//
// De app gebruikt TypeScript 7 (native compiler, zonder JavaScript-API). typescript-eslint heeft die API nog nodig
// en ondersteunt t/m TypeScript 6.0; daarom laten we alléén typescript-eslint de meegeleverde TypeScript 6
// (devDependency "typescript-voor-eslint") laden. De build en `tsc --noEmit` blijven TypeScript 7 gebruiken.
import Module, { createRequire } from 'node:module';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

const require = createRequire(import.meta.url);
const ts6 = require.resolve('typescript-voor-eslint');
const origineel = Module._resolveFilename;
Module._resolveFilename = function (verzoek, ouder, ...rest) {
  if (verzoek === 'typescript' && /[\\/](@?typescript-eslint|ts-api-utils)[\\/]/.test(ouder?.filename ?? '')) return ts6;
  return origineel.call(this, verzoek, ouder, ...rest);
};
const tseslint = (await import('typescript-eslint')).default;

export default tseslint.config(
  {
    ignores: [
      'dist',
      'pc/dist',
      'pc/bouw',
      'dev-dist',
      'coverage',
      'design-review',
      'node_modules',
      'worker/node_modules',
      'worker/.wrangler',
      'playwright-report',
      'test-results',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Preact-hooks volgen dezelfde regels als React-hooks
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off', // bewust: veel effecten lezen de nieuwste waarde via refs
    },
  },
  {
    files: ['**/*.{ts,tsx,mjs,js}'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-non-null-assertion': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  { files: ['scripts/**', 'pc/*.mjs', 'e2e/**', '*.config.*', 'worker/**'], languageOptions: { globals: { ...globals.node } } },
  prettier,
);
