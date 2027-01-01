// Publishes one app variant as an EAS Update that opens in Expo Go (no store build, no native code of our own).
// Runs in CI only, in a throwaway checkout: it turns app.config.ts into a plain app.json so `eas init` can add the
// project id, then publishes. Nothing it writes is committed. Needs EXPO_TOKEN (a GitHub secret), never a key in the repo.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const variant = process.env.APP_VARIANT === 'driver' ? 'driver' : 'traveller';
const run = (cmd) => execSync(cmd, { stdio: ['ignore', 'pipe', 'inherit'], env: process.env }).toString();

const cfg = JSON.parse(run('npx expo config --json --type public'));
const sdk = cfg.sdkVersion; // e.g. 58.0.0: Expo Go loads updates whose runtime is "exposdk:<sdk>"
fs.renameSync('app.config.ts', 'app.config.ts.off');
fs.writeFileSync('app.json', JSON.stringify({ expo: { ...cfg, owner: 'alireza6104s-team', runtimeVersion: `exposdk:${sdk}` } }, null, 2));

// eas update wants the expo-updates package listed (Expo Go already has it built in); only in this throwaway checkout.
if (!JSON.parse(fs.readFileSync('package.json', 'utf8')).dependencies['expo-updates']) run('npx expo install expo-updates');
run('npx eas-cli@latest init --non-interactive --force');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
const projectId = app.expo.extra.eas.projectId;
app.expo.updates = { ...app.expo.updates, url: `https://u.expo.dev/${projectId}` };
app.expo.runtimeVersion = `exposdk:${sdk}`;
fs.writeFileSync('app.json', JSON.stringify(app, null, 2));

const msg = `${variant} ${(process.env.GITHUB_SHA ?? 'local').slice(0, 7)}`;
const out = JSON.parse(run(`npx eas-cli@latest update --branch preview --message "${msg}" --platform all --non-interactive --json`));
const group = out[0]?.group;
const link = `exp://u.expo.dev/${projectId}/group/${group}`;
const page = `https://expo.dev/accounts/alireza6104s-team/projects/${app.expo.slug}/updates/${group}`;
console.log(`${app.expo.name}: ${page}`);
if (process.env.GITHUB_STEP_SUMMARY)
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${app.expo.name}\n- Open in Expo Go: \`${link}\`\n- Update page (has a QR code): ${page}\n\n`);
fs.renameSync('app.config.ts.off', 'app.config.ts');
