// ESLint: real mistakes (undefined names, unused imports, unreachable code)
// across the extension, scripts and tests, and eslint-plugin-no-unsanitized,
// which flags HTML built from values that might not be escaped
// (innerHTML, insertAdjacentHTML, document.write). Text from Schoology goes
// through escapeHtml and links through safeUrl (extension/src/html.js).
import js from '@eslint/js';
import globals from 'globals';
import noUnsanitized from 'eslint-plugin-no-unsanitized';

export default [
  { ignores: ['.*/**', 'dist/**', 'dist-*/**', 'out/**', 'node_modules/**', 'safari/**', 'site/**', 'test-results/**', 'playwright-report/**', 'test/probe/**'] },
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.webextensions, __DEV__: 'readonly', __WHATS_NEW__: 'readonly', __WEB_ROLE__: 'readonly', __WEB_MANIFEST__: 'readonly' },
    },
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      // `let x = fallback; try { x = … }` reads fine; not worth flagging.
      'no-useless-assignment': 'off',
    },
  },
  // Node only outside the extension (the extension runs in browsers).
  {
    files: ['scripts/**', 'test/**', '*.js', '*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ['extension/**/*.js'],
    plugins: { 'no-unsanitized': noUnsanitized },
    rules: {
      'no-unsanitized/method': 'error',
      'no-unsanitized/property': 'error',
    },
  },
];
