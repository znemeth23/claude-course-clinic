import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/wait-times.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/script.js': ['script.js', 'text/javascript; charset=utf-8']
};
const OPEN_TIME = new Date('2026-12-10T10:00:00-05:00');  //changed to reflect clinic time zone
const CLOSED_TIME = new Date('2026-12-10T20:00:00-05:00');

let server;
let baseURL;

test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/wait-times') {
      await handler(req, res);
      return;
    }
    const entry = STATIC_FILES[pathname];
    if (!entry) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }
    res.setHeader('Content-Type', entry[1]);
    res.end(await readFile(path.join(ROOT, entry[0])));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function expectNoA11yViolations(page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test('edge cache expires before the 5-minute client refresh', async () => {
  const headers = {};
  await handler({ method: 'GET' }, { setHeader: (key, value) => { headers[key] = value; }, end: () => {} });

  const sMaxAge = Number(/s-maxage=(\d+)/.exec(headers['Cache-Control'])[1]);
  expect(sMaxAge).toBeLessThan(300);
  expect(headers['Cache-Control']).not.toContain('stale-while-revalidate');
});

function mockApi(page, body) {
  return page.route('**/api/wait-times', (route) => route.fulfill({ json: body }));
}

test('shows the wait time during opening hours with no accessibility violations', async ({ page }) => {
  await page.clock.setFixedTime(OPEN_TIME);
  await page.goto(baseURL);

  const waitTime = page.locator('#wait-time');
  await expect(waitTime).toHaveText(/minute|hour/);
  await expect(page.locator('#last-synced')).toHaveAttribute('datetime', /\d{4}-\d{2}-\d{2}T/);
  await expect(page.locator('#wait-live')).toHaveAttribute('aria-live', 'polite');
  await expect(page.getByText('This wait time is an estimate, not an exact value.')).toBeVisible();
  await expect(page.getByText('This applies to clinic reception. Individual department wait times may differ.')).toBeVisible();

  const fontSize = await waitTime.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(64);

  await expectNoA11yViolations(page);
});

test('has no horizontal overflow or accessibility violations on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(OPEN_TIME);
  await mockApi(page, { waitMinutes: 175, timestamp: OPEN_TIME.toISOString(), stale: false });
  await page.goto(baseURL);

  await expect(page.locator('#wait-time')).toHaveText('2 hours 55 minutes');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await expect(page.locator('.site-footer')).toBeInViewport({ ratio: 1 });

  await expectNoA11yViolations(page);
});

test('displays zero wait time as "0 minutes"', async ({ page }) => {
  await page.clock.setFixedTime(OPEN_TIME);
  await mockApi(page, { waitMinutes: 0, timestamp: OPEN_TIME.toISOString(), stale: false });
  await page.goto(baseURL);

  await expect(page.locator('#wait-time')).toHaveText('0 minutes');
});

test('shows the last known value with a warning when data is stale', async ({ page }) => {
  await page.clock.setFixedTime(OPEN_TIME);
  await mockApi(page, { waitMinutes: 25, timestamp: OPEN_TIME.toISOString(), stale: true });
  await page.goto(baseURL);

  await expect(page.locator('#wait-time')).toHaveText('25 minutes');
  await expect(page.locator('#status-message')).toContainText('Data may be outdated');

  await expectNoA11yViolations(page);
});

test('treats a negative wait time like missing data', async ({ page }) => {
  await page.clock.setFixedTime(OPEN_TIME);
  await mockApi(page, { waitMinutes: -10, timestamp: OPEN_TIME.toISOString(), stale: false });
  await page.goto(baseURL);

  await expect(page.locator('#wait-time')).toHaveText('No data available');
  await expect(page.locator('#status-message')).toContainText('not available');
});

test('keeps the last known value when the API becomes unreachable', async ({ page }) => {
  await page.clock.setFixedTime(OPEN_TIME);
  await mockApi(page, { waitMinutes: 40, timestamp: OPEN_TIME.toISOString(), stale: false });
  await page.goto(baseURL);
  await expect(page.locator('#wait-time')).toHaveText('40 minutes');

  await page.unrouteAll();
  await page.route('**/api/wait-times', (route) => route.abort());
  await page.reload();

  await expect(page.locator('#wait-time')).toHaveText('40 minutes');
  await expect(page.locator('#status-message')).toContainText('Data may be outdated');
});

test('shows a closed message outside opening hours with no accessibility violations', async ({ page }) => {
  await page.clock.setFixedTime(CLOSED_TIME);
  await page.goto(baseURL);

  await expect(page.locator('#wait-time')).toHaveText('Closed');
  await expect(page.locator('#status-message')).toContainText('The clinic is currently closed');

  await expectNoA11yViolations(page);
});
