// Publishes one app variant as an EAS Update that opens in Expo Go (no store build, no native code of our own).
// Runs in CI only, in a throwaway checkout (one job per variant): it turns app.config.ts into a plain app.json so
// `eas init` can add the project id, then publishes. Nothing it writes is committed. Needs EXPO_TOKEN (a GitHub secret)
// and EXPO_OWNER (a repository variable); no key ever goes into the repo or the app config.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const EAS = 'eas-cli@28.5.0'; // pinned: the token is present when it runs
const owner = process.env.EXPO_OWNER;
if (!owner || !/^[a-z0-9-]+$/i.test(owner)) throw new Error('EXPO_OWNER is missing or not an Expo account name');
const variant = process.env.APP_VARIANT === 'driver' ? 'driver' : 'traveller';
const run = (args) => execFileSync('npx', ['--yes', ...args], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env }).toString();
const saved = ['package.json', 'package-lock.json'].map((f) => [f, fs.readFileSync(f)]);

try {
  const cfg = JSON.parse(run(['expo', 'config', '--json', '--type', 'public']));
  const runtime = `exposdk:${cfg.sdkVersion}`; // Expo Go loads updates made for its own SDK
  fs.renameSync('app.config.ts', 'app.config.ts.off');
  fs.writeFileSync('app.json', JSON.stringify({ expo: { ...cfg, owner, runtimeVersion: runtime } }, null, 2));
  // eas update wants expo-updates listed (Expo Go has it built in); only in this throwaway checkout.
  if (!JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies['expo-updates']) run(['expo', 'install', 'expo-updates', '--', '--ignore-scripts']);

  run([EAS, 'init', '--non-interactive', '--force']);
  const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
  const projectId = app.expo.extra.eas.projectId;
  app.expo.updates = { ...app.expo.updates, url: `https://u.expo.dev/${projectId}` };
  app.expo.runtimeVersion = runtime;
  fs.writeFileSync('app.json', JSON.stringify(app, null, 2));

  const msg = `${variant} ${(process.env.GITHUB_SHA ?? 'local').slice(0, 7)}`;
  const out = JSON.parse(run([EAS, 'update', '--branch', 'preview', '--message', msg, '--platform', 'all', '--non-interactive', '--json']));
  const group = out[0]?.group;
  const page = `https://expo.dev/accounts/${owner}/projects/${app.expo.slug}/updates/${group}`;
  console.log(`${app.expo.name} (project ${projectId}): ${page}`);
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${app.expo.name}\n- Project: ${projectId}\n- Open in Expo Go: \`exp://u.expo.dev/${projectId}/group/${group}\`\n- Update page (QR code): ${page}\n\n`);
} finally {
  fs.rmSync('app.json', { force: true });
  if (fs.existsSync('app.config.ts.off')) fs.renameSync('app.config.ts.off', 'app.config.ts');
  for (const [f, b] of saved) fs.writeFileSync(f, b);
}
