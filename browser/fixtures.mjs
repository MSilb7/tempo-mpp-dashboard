import {test as base, expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const synthetic = JSON.parse(readFileSync(new URL('../data/dashboard-demo.json', import.meta.url)));
if (synthetic.synthetic !== true || synthetic.schemaVersion !== 1) {
  throw new Error('Browser tests require the bundled synthetic fixture.');
}

export const test = base.extend({
  demo: ['acceptance', {option:true, scope:'worker'}],
  // Always create an owned, ephemeral server. No supplied URL, warehouse, private
  // mode or existing user preview can be selected by this harness.
  previewURL: [async ({demo}, use) => {
    const server = spawn('python3', ['scripts/preview.py', '--port', '0', '--demo', demo], {
      cwd: root,
      env: {PATH: process.env.PATH, PYTHONUNBUFFERED: '1', PYTHONNOUSERSITE: '1'},
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stopped = new Promise(resolve => server.once('close', resolve));
    server.stderr.resume();
    try {
      const url = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Synthetic preview startup timed out')), 10_000);
        let output = '';
        const finish = (error, value) => {
          clearTimeout(timer);
          error ? reject(error) : resolve(value);
        };
        server.once('error', () => finish(new Error('Could not start synthetic preview')));
        server.once('exit', () => finish(new Error('Synthetic preview exited during startup')));
        server.stdout.on('data', chunk => {
          output = (output + chunk.toString()).slice(-4096);
          const match = output.match(/Synthetic: (http:\/\/127\.0\.0\.1:\d+) /);
          if (match) finish(null, match[1]);
        });
      });
      await use(url);
    } finally {
      server.kill('SIGTERM');
      await stopped;
    }
  }, {scope: 'worker'}],
  page: async ({context, previewURL}, use) => {
    const violations = [];
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin !== previewURL) {
        violations.push('Request outside owned synthetic preview');
        return route.abort();
      }
      return route.continue();
    });
    await context.routeWebSocket('**/*', socket => {
      violations.push('Unexpected WebSocket');
      socket.close();
    });
    const page = await context.newPage();
    page.on('pageerror', () => violations.push('Uncaught browser error'));
    await use(page);
    expect(violations, 'No external requests or uncaught browser errors').toEqual([]);
  },
});

export {expect};

export async function openDashboard(page, url) {
  const response = page.waitForResponse(r => r.url() === `${url}/api/dashboard`);
  await page.goto(url);
  const payload = await (await response).json();
  expect(payload.synthetic).toBe(true);
  expect(payload.publication).toBe(synthetic.publication);
  await expect(page.locator('#mode')).toHaveText('Synthetic acceptance sample');
  await expect(page.locator('#dashboard')).toBeVisible();
}
