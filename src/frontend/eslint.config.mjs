import nextPlugin from '@next/eslint-plugin-next';
import reactPlugin from 'eslint-plugin-react';
import hooksPlugin from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default [
  {
    // lib/vendor: copies of generated files (scripts/build-logo-assets.mjs)
    ignores: ['node_modules/**', '.next/**', '.next-*/**', 'out/**', 'build/**', 'next-env.d.ts', 'lib/vendor/**']
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    plugins: {
      '@next/next': nextPlugin,
      'react': reactPlugin,
      'react-hooks': hooksPlugin,
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      ...hooksPlugin.configs.recommended.rules,
      // Disable overly strict React 19 compiler rules that flag valid patterns
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/incompatible-library': 'off',
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },
  {
    // CommonJS entrypoints (e.g. scripts/start-standalone.cjs) load with require()
    files: ['**/*.cjs'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
];
