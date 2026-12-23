/**
 * Сценарий 13 — AD-110: сервер отдаёт страницу с содержимым, мини-апп не мигает.
 *
 * Раньше обёртка страниц на сервере всегда отдавала крутилку: поисковик видел
 * пустую страницу. Теперь:
 *  - HTML с сервера содержит текст, h1 и разметку товара (Product, BreadcrumbList);
 *  - на сайте страница видна с первого кадра, крутилки нет;
 *  - в мини-аппе до конца входа по Telegram видна только крутилка, страница —
 *    после него, один раз: «страница → крутилка → страница» не бывает;
 *  - гидратация сходится и у анонима, и у вошедшего (стор стартует анонимом);
 *  - кабинет ждёт входа по Telegram, а не уводит на вход раньше времени.
 *
 * Кадры пишутся из init-скрипта на каждый requestAnimationFrame — то есть
 * ровно то, что увидел бы человек.
 */
import { Page, APIRequestContext } from '@playwright/test';
import { test, expect, linkedTelegramUser, unknownTelegramUser, injectTelegramWebApp } from '../fixtures';
import { BASE, SITE_URL, BOT_TOKEN, apiLogin, apiMe, ensureTelegramLinked } from '../helpers/api';

const LINKED_EMAIL = process.env.SITE_LINKED_EMAIL ?? '';
const LINKED_PASSWORD = process.env.SITE_LINKED_PASSWORD ?? '';
const LOCALES = ['uk', 'ru', 'en'];
const HYDRATION = /hydrat|did not match|Minified React error #(418|423|425)/i;

type Frame = { t: number; pending: boolean; hasWrapper: boolean; content: boolean; loader: boolean };

async function recordFrames(page: Page) {
  await page.addInitScript(() => {
    const w = window as any;
    w.__frames = [];
    const sample = () => {
      const wrapper = document.getElementById('wrapper');
      const loader = document.querySelector('.tg-auth-loader');
      w.__frames.push({
        t: Math.round(performance.now()),
        pending: document.documentElement.classList.contains('tg-auth-pending'),
        hasWrapper: !!wrapper,
        content: !!wrapper && getComputedStyle(wrapper).visibility === 'visible',
        loader: !!loader && getComputedStyle(loader).display !== 'none',
      });
      if (w.__frames.length < 5000) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

const frames = (page: Page): Promise<Frame[]> =>
  page.evaluate(() => (window as any).__frames.filter((f: Frame) => f.hasWrapper));

/** Сколько раз видимость страницы переключалась: 0 — всё время одна, 1 — открылась один раз. */
const switches = (list: Frame[]) => list.slice(1).filter((f, i) => f.content !== list[i].content).length;

function watchHydration(page: Page) {
  const errors: string[] = [];
  const where = () => new URL(page.url()).pathname;
  page.on('console', (m) => { if (m.type() === 'error' && HYDRATION.test(m.text())) errors.push(`${where()}: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => { if (HYDRATION.test(String(e))) errors.push(`${where()}: ${String(e).slice(0, 300)}`); });
  return errors;
}

/** Адреса из sitemap стенда: первая категория и первый товар. */
async function sitemapPaths(request: APIRequestContext) {
  const xml = await (await request.get(`${SITE_URL}/sitemap.xml`)).text();
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  const category = locs.find((p) => p.startsWith('/uk/category/'))!;
  const product = locs.find((p) => p.startsWith('/uk/product/'))!;
  expect(category, 'в sitemap нет категорий').toBeTruthy();
  expect(product, 'в sitemap нет товаров').toBeTruthy();
  return { category: category.replace(/^\/uk/, ''), product: product.replace(/^\/uk/, '') };
}

const visibleText = (html: string) =>
  html
    .replace(/<head[\s\S]*?<\/head>/i, '')
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

test.describe('AD-110: HTML с сервера', () => {
  test('главная, категория, «Про нас» и товар отдают текст и h1 на всех языках', async ({ request }) => {
    const { category, product } = await sitemapPaths(request);
    for (const locale of LOCALES) {
      for (const path of ['/', category, '/about', product]) {
        const res = await request.get(`${SITE_URL}/${locale}${path}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
        });
        expect(res.status(), `${locale}${path}`).toBe(200);
        const html = await res.text();
        expect(visibleText(html).length, `${locale}${path}: видимый текст`).toBeGreaterThan(500);
        expect(html, `${locale}${path}: h1`).toMatch(/<h1[^>]*>\s*[^<\s][^<]*<\/h1>/);
        expect(html, `${locale}${path}: класс мини-аппа не должен приходить с сервера`).not.toMatch(/<html[^>]*tg-auth-pending/);
      }
      const html = await (await request.get(`${SITE_URL}/${locale}${product}`)).text();
      expect(html).toContain('"@type":"Product"');
      expect(html).toContain('"@type":"BreadcrumbList"');
      expect(html).toMatch(/"price":"\d+\.\d{2}"/);
    }
  });
});

test.describe('AD-110: сайт', () => {
  test('аноним: страница видна с первого кадра, крутилки нет, гидратация сходится', async ({ page, request }) => {
    const { category, product } = await sitemapPaths(request);
    const errors = watchHydration(page);
    await recordFrames(page);
    for (const path of ['', category, '/about', product]) {
      await page.goto(`${BASE}${path}`, { waitUntil: 'load' });
      await page.waitForTimeout(2_000); // гидратация и восстановление сессии
      const list = await frames(page);
      expect(list.length, path).toBeGreaterThan(0);
      expect(list.every((f) => f.content && !f.loader && !f.pending), `${path}: страница скрывалась`).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test('вошедший: гидратация сходится, сессия восстанавливается, кабинет открыт', async ({ page, request }) => {
    test.skip(!LINKED_EMAIL || !LINKED_PASSWORD, 'SITE_LINKED_EMAIL / SITE_LINKED_PASSWORD not configured');
    const token = await apiLogin(request, LINKED_EMAIL, LINKED_PASSWORD);
    const me = await apiMe(request, token);
    await page.addInitScript(({ token, me }) => {
      if (!localStorage.getItem('userInfo')) {
        localStorage.setItem('userInfo', JSON.stringify({ accessToken: token, user: me }));
      }
    }, { token, me });
    const { product } = await sitemapPaths(request);
    const errors = watchHydration(page);
    await recordFrames(page);

    for (const path of ['', product]) {
      await page.goto(`${BASE}${path}`);
      await expect(page.locator('a[href*="/profile"]').first()).toBeAttached({ timeout: 10_000 });
      const list = await frames(page);
      expect(list.every((f) => f.content && !f.loader), `${path}: страница скрывалась`).toBe(true);
    }
    await page.goto(`${BASE}/cabinet`);
    await page.waitForTimeout(2_000);
    await expect(page).not.toHaveURL(/\/login/);
    expect(errors).toEqual([]);
  });
});

test.describe('AD-110: мини-апп', () => {
  test.beforeAll(async ({ request }) => {
    test.skip(!LINKED_EMAIL || !LINKED_PASSWORD, 'SITE_LINKED_EMAIL / SITE_LINKED_PASSWORD not configured');
    const token = await apiLogin(request, LINKED_EMAIL, LINKED_PASSWORD);
    await ensureTelegramLinked(request, token, linkedTelegramUser);
  });

  for (const [who, user, loggedIn] of [
    ['привязанный Telegram', linkedTelegramUser, true],
    ['незнакомый Telegram', unknownTelegramUser, false],
  ] as const) {
    test(`${who}: до входа только крутилка, страница открывается один раз — после ответа входа`, async ({ page }) => {
      await injectTelegramWebApp(page, { botToken: BOT_TOKEN, user });
      await recordFrames(page);
      const errors = watchHydration(page);
      const auth = page.waitForResponse((r) => r.url().includes('/api/v2/telegram/auth') && r.request().method() === 'POST');

      await page.goto(BASE);
      expect((await auth).status()).toBe(loggedIn ? 200 : 404);
      await expect(page.locator('#wrapper')).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(500);

      const list = await frames(page);
      expect(list[0].content, 'первый кадр со страницей — страница уже видна').toBe(false);
      expect(list[0].loader, 'первый кадр — без крутилки').toBe(true);
      expect(switches(list), 'страница пряталась повторно (мигание)').toBe(1);
      expect(list.filter((f) => f.content).every((f) => !f.loader && !f.pending)).toBe(true);

      // Страница открылась не раньше, чем пришёл ответ входа по Telegram
      const opened = list.find((f) => f.content)!.t;
      const authEnd = await page.evaluate(() =>
        performance.getEntriesByType('resource').find((e) => e.name.includes('/telegram/auth'))?.responseEnd ?? Infinity);
      expect(opened).toBeGreaterThanOrEqual(Math.floor(authEnd));

      const link = page.locator(`a[href*="/${loggedIn ? 'profile' : 'login'}"]`).first();
      await expect(link).toBeAttached();
      await expect(page).not.toHaveURL(/\/login/);
      expect(errors).toEqual([]);
    });
  }

  test('переход внутри мини-аппа после входа крутилку не показывает', async ({ linkedTelegramPage: page }) => {
    await recordFrames(page);
    await page.goto(BASE);
    await expect(page.locator('a[href*="/profile"]').first()).toBeAttached({ timeout: 10_000 });
    await page.locator('a[href*="/product/"]').first().click();
    await expect(page).toHaveURL(/\/product\//, { timeout: 15_000 });
    await expect(page.locator('h1').first()).toBeVisible();
    const list = await frames(page); // тот же документ: клиентский переход
    expect(switches(list)).toBe(1);
  });

  test('Telegram Desktop без хранилища: кабинет ждёт входа и не уводит на /login', async ({ page }) => {
    // В WebView Telegram Desktop localStorage не пишется — сессия живёт только в
    // Redux, и каждая перезагрузка начинается без неё.
    // Порядок важен: сначала Telegram (он кладёт initParams, как SDK), потом отказ хранилища.
    await injectTelegramWebApp(page, { botToken: BOT_TOKEN, user: linkedTelegramUser });
    // Вариант «запись молча не сохраняется». Вариант «запись бросает» роняет любую
    // страницу ещё до AD-110 (utils/localstorage.js без try) — отдельный дефект.
    await page.addInitScript(() => {
      Storage.prototype.setItem = function () {};
    });
    const errors = watchHydration(page);

    const auth = page.waitForResponse((r) => r.url().includes('/api/v2/telegram/auth'));
    await page.goto(`${BASE}/cabinet`);
    expect((await auth).status()).toBe(200);
    await page.waitForTimeout(2_000);
    await expect(page).toHaveURL(/\/cabinet/);
    await expect(page.locator('#wrapper')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
