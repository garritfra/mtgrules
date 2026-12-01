// Lint: undefined names, unused code, accidental globals. `npm run lint`
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'app/data/', 'app/app.js', 'app/cards-worker.js', 'test-results/', 'playwright-report/', 'build/t*.js'] },
  {
    files: ['app/src/**/*.js', 'worker/**/*.js', 'tests/**/*.js', '*.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser, ...globals.worker, ...globals.node, HTMLRewriter: 'readonly' } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'prefer-const': ['error', { destructuring: 'all' }],
      'no-var': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
];
