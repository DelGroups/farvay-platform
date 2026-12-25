import next from 'eslint-config-next';

const config = [
  { ignores: ['.next/**', 'node_modules/**', 'public/**', 'designs/**', 'test-results/**', 'playwright-report/**'] },
  ...next,
  {
    rules: {
      // The approved pages are served as finished HTML, not React routes, so links to them are plain <a>.
      '@next/next/no-html-link-for-pages': 'off',
    },
  },
];

export default config;
