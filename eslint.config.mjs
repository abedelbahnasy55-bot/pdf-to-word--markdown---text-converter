import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', '.jobs/**/*'],
  },
  {
    ...firebaseRulesPlugin.configs['flat/recommended'],
    files: ['**/*.rules'],
  },
];
