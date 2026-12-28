import { expect, test } from '@playwright/test';
import { authBaseURL } from '../server/base-url';

// Google and Apple send people back only to the address registered with them, so production must never use
// the address of a single deployment.
test('sign-in links come back to the public address', ({}, info) => {
  test.skip(info.project.name === 'phone', 'no page involved');
  const vercel = { VERCEL_URL: 'farvay-abc123-team.vercel.app', VERCEL_BRANCH_URL: 'farvay-git-x-team.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'farvay.vercel.app' };
  expect(authBaseURL({ ...vercel, VERCEL_ENV: 'production' })).toBe('https://farvay.vercel.app');
  expect(authBaseURL({ ...vercel, VERCEL_ENV: 'preview' })).toBe('https://farvay-git-x-team.vercel.app');
  expect(authBaseURL({ ...vercel, VERCEL_ENV: 'production', BETTER_AUTH_URL: 'https://farvay.example' })).toBe('https://farvay.example');
  expect(authBaseURL({})).toBeUndefined();
});
