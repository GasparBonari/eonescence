import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.{ts,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // The engine must stay pure and deterministic: no UI or rendering code,
    // no wall-clock time, no unseeded randomness, no engine-dependent maths.
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'three', 'three/*', '@react-three/*', 'zustand'],
              message: 'src/sim must not depend on UI or rendering.',
            },
            { group: ['../*'], message: 'src/sim must not import from outside src/sim.' },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        ...['random', 'sin', 'cos', 'tan', 'atan2', 'exp', 'pow', 'log', 'hypot', 'cbrt'].map((property) => ({
          object: 'Math',
          property,
          message:
            'Not allowed in the simulation: use the seeded RNG, or only + − × ÷ and Math.sqrt (see docs/BRIEF.md §4).',
        })),
        { object: 'Date', property: 'now', message: 'No wall-clock time in the simulation.' },
        { object: 'performance', property: 'now', message: 'No wall-clock time in the simulation.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: 'BinaryExpression[operator="**"]', message: 'Use multiplication: ** may differ between engines.' },
      ],
    },
  },
);
