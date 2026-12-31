import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Game, beats } from '../src/engine/Game.js';
import { buildRosco } from '../src/data/questions.js';
import { questionSpeech } from '../src/engine/phrases.js';

// Dobles de prueba: verifican la coordinación, no reemplazan al reconocedor real de la app.
function setup({ seconds = 150, mic = true, brain, questions = buildRosco({ level: 1 }) } = {}) {
  const log = []; let speaking = false; let micOpen = false; let game;
  const problems = [];
  const speaker = {
    speak: (text, { signal }) => new Promise((res, rej) => {
      if (micOpen) problems.push(`micrófono abierto mientras habla: ${text}`);
      speaking = true; log.push(['say', text]);
      const t = setTimeout(() => { speaking = false; res(); }, 800);
      signal.addEventListener('abort', () => { clearTimeout(t); speaking = false; rej(new DOMException('x', 'AbortError')); });
    }),
  };
  const listener = {
    open: (cb) => {
      if (speaking) problems.push('el micrófono se abrió con el presentador hablando');
      micOpen = true; let closed = false;
      setTimeout(() => { if (closed) return; cb.onReady(); brain?.({ cb: Object.fromEntries(Object.entries(cb).map(([k, f]) => [k, (...a) => { if (!closed) f(...a); }])), game }); }, 100);
      return () => { closed = true; micOpen = false; };
    },
  };
  const audio = { duck: 'full', playMusic: (n) => log.push(['music', n]), stopMusic() {}, sfx: (n) => log.push(['sfx', n]), setDuck(m) { this.duck = m; } };
  const done = vi.fn();
  game = new Game({ audio, speaker, listener, questions, config: { name: 'Ana', seconds, mic, level: 1 }, best: null, onFinish: done });
  let prev = game.getState();
  game.subscribe(() => {
    const s = game.getState();
    if (s.timeLeft < prev.timeLeft && speaking) problems.push('el reloj corrió mientras hablaba el presentador');
    if (micOpen && audio.duck !== 'listening') problems.push(`música sin silenciar con el micrófono abierto (${audio.duck})`);
    prev = s;
  });
  return { game, log, problems, done, audio, isOpen: () => micOpen };
}
const cur = (g) => g.getState().letters[g.getState().index]?.q;

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] }));
afterEach(() => vi.useRealTimers());

describe('partida completa por voz', () => {
  it('acierta las 27 y completa el rosco sin pisarse nunca', async () => {
    const s = setup({ brain: ({ cb, game }) => { if (game.getState().phase === 'playing') setTimeout(() => cb.onFinal([cur(game).answer.toUpperCase()], 0.9), 600); } });
    s.game.run(); await vi.advanceTimersByTimeAsync(400000);
    expect(s.problems).toEqual([]);
    expect(s.game.getState().phase).toBe('finished');
    expect(s.game.getState().result).toMatchObject({ correct: 27, wrong: 0, unanswered: 0, reason: 'complete', record: true });
    expect(s.game.getState().result.used).toBeGreaterThanOrEqual(15);
    expect(s.game.getState().result.used).toBeLessThanOrEqual(18);
    expect(s.log).toContainEqual(['music', 'victory']);
    expect(s.done).toHaveBeenCalledTimes(1);
  });

  it('pasapalabra deja pendiente y retoma en la segunda vuelta; la errada queda bloqueada', async () => {
    let n = 0;
    const s = setup({ brain: ({ cb, game }) => { if (game.getState().phase !== 'playing') return; n++;
      const t = game.getState().lap === 1 ? (n === 1 ? 'pasapalabra' : n === 2 ? 'zzkrt' : cur(game).answer) : cur(game).answer;
      setTimeout(() => cb.onFinal([t], 0.9), 300); } });
    s.game.run(); await vi.advanceTimersByTimeAsync(400000);
    expect(s.problems).toEqual([]);
    const st = s.game.getState();
    expect(st.letters[0].status).toBe('correct');
    expect(st.letters[1].status).toBe('wrong');
    expect(st.result).toMatchObject({ correct: 26, wrong: 1 });
    expect(st.lap).toBe(2);
    expect(s.log.filter(([k, t]) => k === 'say' && t === questionSpeech(st.letters[1].q))).toHaveLength(1);
  });

  it('acepta un acierto parcial estable sin esperar el cierre del reconocedor', async () => {
    const s = setup({ brain: ({ cb, game }) => { if (game.getState().phase === 'playing') cb.onInterim(cur(game).answer); } });
    s.game.run(); await vi.advanceTimersByTimeAsync(400000);
    expect(s.game.getState().result.correct).toBe(27);
  });
});

describe('tiempo', () => {
  it('se agota, avisa a los 30 y a los 10 segundos y muestra pendientes', async () => {
    const s = setup({ seconds: 60, brain: ({ cb, game }) => { if (game.getState().phase === 'playing') setTimeout(() => cb.onFinal(['pasapalabra'], 0.9), 2500); } });
    s.game.run(); await vi.advanceTimersByTimeAsync(300000);
    expect(s.problems).toEqual([]);
    const said = s.log.filter(([k]) => k === 'say').map(([, t]) => t);
    expect(said.some((t) => /treinta segundos/i.test(t))).toBe(true);
    expect(said.filter((t) => /diez segundos/i.test(t))).toHaveLength(1);
    expect(s.log).toContainEqual(['music', 'tension']);
    expect(s.game.getState().result).toMatchObject({ reason: 'time', unanswered: 27, used: 60 });
  });
});

describe('controles', () => {
  const toTurn = async (s) => { s.game.run(); for (let i = 0; i < 400 && s.game.getState().mode !== 'listening' && s.game.getState().mode !== 'typing'; i++) await vi.advanceTimersByTimeAsync(50); };

  it('pausa por voz congela el reloj y continuar relee la misma pregunta', async () => {
    let step = 0;
    const s = setup({ brain: ({ cb }) => { step++; if (step === 1) setTimeout(() => cb.onFinal(['pausa'], 0.9), 500); } });
    await toTurn(s); await vi.advanceTimersByTimeAsync(3000);
    expect(s.game.getState().paused).toBe(true);
    const left = s.game.getState().timeLeft;
    await vi.advanceTimersByTimeAsync(60000);
    expect(s.game.getState().timeLeft).toBe(left);
    s.game.command('resume'); await vi.advanceTimersByTimeAsync(3000);
    expect(s.game.getState()).toMatchObject({ paused: false, index: 0, mode: 'listening' });
    expect(s.problems).toEqual([]);
  });

  it('terminar pide confirmación: «no» vuelve, «sí» cierra', async () => {
    const said = ['terminar partida', 'no', 'terminar partida', 'sí']; const s = setup({ brain: ({ cb }) => { const t = said.shift(); if (t) setTimeout(() => cb.onFinal([t], 0.9), 200); } });
    await toTurn(s); await vi.advanceTimersByTimeAsync(40000);
    expect(said).toEqual([]);
    expect(s.game.getState().result.reason).toBe('ended');
  });

  it('terminar desde la pausa y arrepentirse vuelve a la pausa', async () => {
    const s = setup(); await toTurn(s);
    s.game.command('pause'); await vi.advanceTimersByTimeAsync(100); s.game.command('end'); await vi.advanceTimersByTimeAsync(100);
    expect(s.game.getState().confirming).toBe(true);
    s.game.command('no'); await vi.advanceTimersByTimeAsync(2000);
    expect(s.game.getState()).toMatchObject({ confirming: false, paused: true });
    s.game.command('resume'); await vi.advanceTimersByTimeAsync(3000);
    expect(s.game.getState()).toMatchObject({ paused: false, mode: 'listening' });
  });

  it('repetir relee, y las respuestas dudosas se piden de nuevo una sola vez', async () => {
    const q = buildRosco({ level: 1 }); let n = 0;
    const s = setup({ questions: q, brain: ({ cb }) => { n++; const t = ['repetir', 'murmullo', 'murmullo'][n - 1]; if (t) setTimeout(() => cb.onFinal([t], 0.2), 200); } });
    await toTurn(s); await vi.advanceTimersByTimeAsync(12000);
    expect(s.log.filter(([, t]) => t === questionSpeech(q[0]))).toHaveLength(2);
    expect(s.game.getState().letters[0].status).toBe('wrong');
  });

  it('si el micrófono falla sigue con teclado', async () => {
    const s = setup({ brain: ({ cb }) => cb.onFatal('denied') });
    await toTurn(s); await vi.advanceTimersByTimeAsync(3000);
    expect(s.game.getState()).toMatchObject({ micOn: false, micError: 'denied', mode: 'typing' });
    s.game.submit(cur(s.game).answer); await vi.advanceTimersByTimeAsync(100);
    expect(s.game.getState().letters[0].status).toBe('correct');
  });

  it('se puede contestar por teclado antes de que termine la lectura', async () => {
    const s = setup({ mic: false }); s.game.run();
    for (let i = 0; i < 400 && !s.game.getState().reading; i++) await vi.advanceTimersByTimeAsync(20);
    s.game.submit(cur(s.game).answer); await vi.advanceTimersByTimeAsync(100);
    expect(s.game.getState().letters[0].status).toBe('correct');
  });

  it('abandonar libera el micrófono', async () => {
    const s = setup(); await toTurn(s); expect(s.isOpen()).toBe(true);
    s.game.dispose(); await vi.advanceTimersByTimeAsync(5000); expect(s.isOpen()).toBe(false);
  });
});

it('récord: aciertos, luego errores, luego tiempo', () => {
  const b = { correct: 10, wrong: 2, used: 100 };
  expect(beats({ correct: 11, wrong: 9, used: 150 }, b)).toBe(true);
  expect(beats({ correct: 10, wrong: 2, used: 90 }, b)).toBe(true);
  expect(beats({ correct: 10, wrong: 3, used: 10 }, b)).toBe(false);
});
