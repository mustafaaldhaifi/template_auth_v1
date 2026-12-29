const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['dist/**'] },
  {
    // Keep hydration and recovery deadline updates visible during the workspace migration.
    files: ['src/hooks/use-appearance.tsx', 'src/hooks/use-language.tsx', 'src/hooks/use-recovery.ts'],
    rules: { 'react-hooks/set-state-in-effect': 'warn' },
  },
]);
