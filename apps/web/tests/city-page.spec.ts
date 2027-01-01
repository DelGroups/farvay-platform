import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { baku } from '../lib/city-page/baku';
import { renderCityPage, renderCityText } from '../lib/city-page/template';
import { CITIES, COUNTRIES, cityOf, DEFAULT_CITY, type City } from '../lib/destinations';

// ADR 0053 step 5: one city page template for every city. Serial: one test adds a made-up city to the shared registry.
test.describe.configure({ mode: 'serial' });
const design = (ext: string) => fs.readFileSync(path.join(__dirname, '..', 'designs', `baku.${ext}`), 'utf8');

test('the template with the launch city content gives the approved page and text twin byte for byte', () => {
  const launch = cityOf(DEFAULT_CITY);
  expect(renderCityPage(design('html'), launch, baku) === design('html')).toBe(true);
  expect(renderCityText(launch, baku)).toBe(design('md'));
});

test('another city gets the same page with its own name, addresses, clock, sun and currency', () => {
  COUNTRIES.push({ id: 'zz', name: 'Testland', currency: 'TST', callingCode: '+999' });
  const town: City = { id: 'testville', country: 'zz', name: 'Testville', zone: 'Europe/Paris', centre: { lat: 1, lng: 2 }, airports: [], services: ['transfers', 'hotels', 'tickets'], live: false };
  CITIES.push(town);
  try {
    const content = { ...baku, country: 'Testland', currencyName: 'test money', lead: 'A ride from Testville airport costs from 9 TST.', sun: { lat: '48.85', lng: '2.35' }, rates: '{USD:1}', scene: '\n<div id="scene"><div class="pl" data-d="2">Testville scene</div>' };
    const html = renderCityPage(design('html'), town, content);
    expect(html).toContain('<title>Testville: transfers, hotels and tickets | Farvay</title>');
    expect(html).toContain('Testville scene');
    expect(html).not.toContain('/assets/baku/baku/');
    expect(html).toContain('href="/testville/transfers?from=gyd');
    expect(html).toContain("timeZone:'Europe/Paris'");
    expect(html).toContain('Math.sin(48.85*r)');
    expect(html).toContain('const RATE={USD:1};');
    expect(html).toContain('<option value="TST">TST</option>');
    expect(html).toContain('28 TST');
    expect(html).toContain('from 9\u00a0TST');
    // No address of the launch city is left (pictures shared by every city stay under /assets).
    expect(html.match(/["'(]\/baku[/.#"]/g)).toBeNull();
    const md = renderCityText(town, content);
    expect(md.startsWith('# Testville, Testland')).toBe(true);
    expect(md).not.toContain('/baku');
    expect(() => renderCityPage(design('html'), town, { ...content, scene: null })).toThrow(/own scene/);
  } finally {
    CITIES.pop();
    COUNTRIES.pop();
  }
});
