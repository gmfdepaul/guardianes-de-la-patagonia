// Prueba de punta a punta sobre el build real. El reconocedor y la voz del navegador se
// reemplazan por dobles SOLO acá, para poder verificar la coordinación sin micrófono.
// Uso: npm run build && npm run e2e   (requiere Playwright)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const html = readFileSync(new URL('../../index.html', import.meta.url));
const server = createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);
const url = `http://localhost:${server.address().port}/`;
const bank = {};
for (const l of readFileSync(new URL('../src/data/bank.txt', import.meta.url), 'utf8').split('\n')) { const p = l.split('|'); if (p.length === 6) bank[`${p[5]}.`] = p[3]; }

const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['microphone'] });
const page = await ctx.newPage(); page.setDefaultTimeout(9000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const check = (ok, what) => { console.log(ok ? '✓' : '✗', what); if (!ok) process.exitCode = 1; };
const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });

await page.addInitScript((bank) => {
  const T = window.__t = { overlap: 0, said: [], mics: 0, script: null, speaking: false, live: new Set() };
  const voices = [{ name: 'Google español', lang: 'es-ES', voiceURI: 'g', localService: false }, { name: 'Microsoft Tomas Online (Natural) - Spanish (Argentina)', lang: 'es-AR', voiceURI: 't', localService: false }];
  let cur;
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, addEventListener() {}, resume() {}, get speaking() { return T.speaking; }, pending: false,
    speak(u) { if (T.live.size) T.overlap++; T.speaking = true; T.said.push(u.text); T.now = u; cur = setTimeout(() => u.onstart?.(), 5); setTimeout(() => { if (T.now === u) { T.now = null; T.speaking = false; u.onend?.(); } }, T.slow || 60); },
    cancel() { clearTimeout(cur); T.now = null; T.speaking = false; } } });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  const res = (t, f) => { const a = [{ transcript: t, confidence: 0.9 }]; a.isFinal = f; return a; };
  window.webkitSpeechRecognition = window.SpeechRecognition = class {
    start() { if (T.speaking) T.overlap++; T.live.add(this); T.mics++; T.lang = this.lang;
      setTimeout(() => { this.onstart?.(); const clue = document.querySelector('.clue')?.textContent; const t = T.script?.(bank[clue], this);
        if (t) setTimeout(() => { if (T.live.has(this)) { this.onresult?.({ resultIndex: 0, results: [res(t.toLowerCase(), false)] }); setTimeout(() => T.live.has(this) && this.onresult?.({ resultIndex: 0, results: [res(t, true)] }), 120); } }, T.think || 60); }, 20); }
    abort() { T.live.delete(this); setTimeout(() => this.onend?.(), 10); }
    stop() { this.abort(); }
  };
}, bank);

const mode = (re, t = 20000) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector('.play')?.dataset.mode || ''), re, { timeout: t });
await page.goto(url); await page.waitForTimeout(500); await shot('1-entrada');
await page.click('text=Entrar al estudio'); await page.waitForSelector('text=También podés decir'); await page.waitForTimeout(900); await shot('2-inicio');
check(await page.locator('#voice').inputValue() === 'browser:t', 'elige sola la voz argentina natural');
await page.fill('#name', 'Lucía');
await page.click('text=Probar micrófono'); await page.waitForTimeout(700); await shot('3-microfono');
check(await page.evaluate(() => +getComputedStyle(document.querySelector('.meter')).getPropertyValue('--lv') > 0), 'el medidor lee el nivel real de entrada'); await page.click('text=Listo');
await page.click('text=Historial'); await page.click('text=Cerrar');

// «Empezar» por voz
await page.selectOption('#voice', 'browser:g');
await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => /Probar audio/.test(b.textContent)).click(); window.__t.script = () => (document.querySelector('.home') ? 'Empezar' : null); });
await page.waitForSelector('.play', { timeout: 8000 }); check(true, 'arranca al decir «empezar»');
await page.evaluate(() => { window.__t.slow = 500; }); await page.waitForTimeout(1900); await shot('4-presentacion');
await page.evaluate(() => { let n = 0; window.__t.slow = 900; window.__t.script = (a) => (a && document.querySelector('.play') ? [a, 'pasapalabra', 'zzkrt', a, a][n++] ?? null : null); });
await page.click('text=Saltar').catch(() => {});
await mode('speaking'); await page.waitForSelector('.clue', { timeout: 20000 }); await page.waitForTimeout(500); await shot('5-lectura');
const clock0 = await page.locator('.digits b').textContent(); check(clock0 === '150', 'el reloj no corre durante la lectura');
await page.waitForSelector('.flash.ok'); await page.waitForTimeout(350); await shot('6-acierto');
await page.waitForSelector('.flash.pass'); await page.waitForSelector('.flash.bad'); await page.waitForTimeout(350); await shot('7-error');
await page.waitForFunction(() => document.querySelectorAll('.ball.correct').length === 3, null, { timeout: 30000 });
await page.waitForFunction(() => document.querySelector('.play')?.dataset.mode === 'listening'); await page.waitForTimeout(1500); await shot('8-escuchando');
check(await page.locator('.digits b').textContent() !== '150', 'el reloj corre durante el turno');
await page.click('.controls >> text=Pausa'); await page.waitForSelector('dialog'); await page.waitForTimeout(400); await shot('9-pausa');
await page.click('dialog button.primary'); await page.waitForSelector('dialog', { state: 'detached' });
await mode('listening');
// Teclado
const clue = await page.locator('.clue').textContent(); await page.keyboard.type(bank[clue]); await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelectorAll('.ball.correct').length === 4); check(true, 'se puede contestar con el teclado');
await page.evaluate(() => { window.__t.slow = 60; window.__t.think = 30; window.__t.script = (a) => a || null; });
await page.waitForSelector('.results', { timeout: 120000 }); await page.waitForTimeout(2500); await shot('10-resultados');
check(await page.locator('.ball.correct').count() === 26 && await page.locator('.ball.wrong').count() === 1, 'segunda vuelta resuelve la pendiente y la errada queda bloqueada');
check(await page.evaluate(() => JSON.parse(localStorage['rosco:history'])[0].correct) === 26, 'guarda la partida en el historial');
check(await page.evaluate(() => window.__t.overlap) === 0, 'el micrófono nunca estuvo abierto mientras hablaba el presentador');
check(await page.evaluate(() => window.__t.lang) === 'es-AR', 'reconoce en español de Argentina');
await page.click('.tabs >> text=Historial'); await page.waitForTimeout(200); await shot('11-historial');
await page.click('text=Volver al inicio'); await page.waitForSelector('text=Récord: 26'); check(true, 'muestra el récord');
for (const [w, h, n] of [[390, 844, 'celular'], [1920, 1080, 'fullhd']]) {
  await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500); await shot(`12-inicio-${n}`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sin desborde horizontal en ${n}`);
}
await page.evaluate(() => { window.__t.script = null; }); await page.click('.lobby >> text=Empezar'); await page.click('text=Saltar'); await page.waitForSelector('.clue', { timeout: 20000 }); await page.waitForTimeout(700); await shot('13-partida-fullhd');
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); await shot('14-partida-celular');
check(errors.length === 0, `sin errores en consola ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); server.close();
