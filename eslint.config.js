import config from '@galexia-agency/eslint-config-galexia'
import drizzle from 'eslint-plugin-drizzle'

export default [
  { ignores: ['.nuxt/**', '.output/**', '.wrangler/**', 'vendor/**', 'worker-configuration.d.ts', '.private/**'] },
  ...config,
  {
    plugins: { drizzle },
    rules: {
      'drizzle/enforce-delete-with-where': 'error',
      'drizzle/enforce-update-with-where': 'error',
      camelcase: ['error', { properties: 'never' }],
      '@typescript-eslint/naming-convention': 'off',
      'no-console': ['error', { allow: ['info', 'error', 'warn'] }]
    }
  }
]
