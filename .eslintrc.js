module.exports = {
  root: true,
  env: {
    es2022: true,
    node: true,
  },
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
  ],
  ignorePatterns: ['build/', 'node_modules/', 'public/', 'scripts/'],
  rules: {
    // The relay logs to stdout on purpose; it is a single-process tool.
    'no-console': 'off',
    'max-len': 'off',
    // P&W's API is snake_case.
    'camelcase': 'off',
    // Test doubles and parsed JSON are genuinely untyped.
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern: '^_'}],
    'no-unused-vars': 'off',
  },
};
