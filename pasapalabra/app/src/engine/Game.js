import { createHost, questionSpeech, spokenTime, spokenScore } from './phrases.js';
import { judge, judgeAll, parseCommand, knownAnswers } from './match.js';
import { BANK } from '../data/questions.js';

/** Se lanza dentro de la secuencia de juego cuando algo la corta (pausa, fin, etc.). */
class Interrupt extends Error { constructor(reason) { super(reason); this.reason = reason; } }

const STABLE_ACCEPT = 350;   // ms sin cambios en la transcripción parcial para dar por buena una respuesta correcta
const STABLE_THINK = 550;    // …para mostrar «procesando» y congelar el reloj
const STABLE_FINAL = 1900;   // …para evaluarla aunque Chrome todavía no la haya cerrado
const TENSION_AT = 20000;

/**
 * Director de la partida. Es una única secuencia asíncrona que coordina voz, música,
 * micrófono y reloj; cada paso se puede interrumpir con un AbortController.
 *
 * Invariante central: el micrófono solo está abierto dentro de awaitInput(), y awaitInput()
 * nunca corre mientras el presentador habla. El reloj solo corre con el turno del jugador abierto.
 */
export class Game {
  constructor({ audio, speaker, listener, questions, config, best, onFinish, rnd }) {
    Object.assign(this, { audio, speaker, listener, config, best, onFinish });
    this.host = createHost(rnd);
    this.listeners = new Set();
    this.name = config.name?.trim() || 'Jugador 1';
    this.total = config.seconds * 1000;
    this.streak = 0; this.bestStreak = 0;
    this.warned = { t30: this.total <= 40000, t10: false };
    this.disposed = false;
    this.step = new AbortController();
    this.state = {
      phase: 'intro', mode: 'idle', line: '', reading: false, showClue: false,
      letters: questions.map((q) => ({ letter: q.letter, q, status: 'idle', given: '' })),
      index: -1, timeLeft: this.total, clockOn: false, lap: 1,
      heard: '', hint: '', flash: null, paused: false, confirming: false,
      micOn: Boolean(config.mic), micError: '', result: null,
    };
  }

  // ───── Estado observable ─────
  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  set(patch) { this.state = { ...this.state, ...patch }; this.listeners.forEach((f) => f()); }
  setLetter(i, patch) { this.set({ letters: this.state.letters.map((l, k) => (k === i ? { ...l, ...patch } : l)) }); }
  count(status) { return this.state.letters.filter((l) => l.status === status).length; }
  get open() { return this.state.letters.filter((l) => l.status === 'idle' || l.status === 'passed').length; }
  get tense() { return this.state.timeLeft <= TENSION_AT; }

  // ───── Acciones externas (botones, teclado) ─────
  command(name) {
    if (this.disposed || this.state.phase === 'finished') return;
    if (this.turn?.(name)) return;                       // el turno abierto sabe qué hacer
    // Se tocó un botón mientras el presentador todavía hablaba: se corta la frase y se ejecuta.
    const early = this.state.paused || this.state.confirming ? ['resume', 'yes', 'no'] : this.state.reading ? ['pass'] : [];
    if (early.includes(name)) { this.queuedCmd = name; this.skip?.abort(); return; }
    if (name === 'pause' && !this.state.paused && !this.state.confirming) this.interrupt('pause');
    else if (name === 'end' && !this.state.confirming) this.interrupt('confirm');
    else if (name === 'repeat' && this.state.phase === 'playing' && !this.state.paused) this.interrupt('repeat');
    else if (name === 'skip') this.skip?.abort();
  }

  submit(text) {
    if (!text.trim() || this.disposed) return;
    if (this.typed) this.typed(text.trim());
    else if (this.state.reading) { this.queued = text.trim(); this.skip?.abort(); } // contestó antes de que termine la lectura
    else { const c = parseCommand(text, ['pause', 'repeat', 'end']); if (c) this.command(c); }
  }

  interrupt(reason) { this.pending = reason; this.step.abort(); }

  dispose() { this.disposed = true; this.interrupt('dispose'); this.stopClock(); this.audio.setDuck('full'); }

  /** El participante activa o corta el micrófono durante la partida. */
  setMic(on) {
    this.set({ micOn: on, micError: '', hint: '' });
    if (this.reopen) this.reopen();
  }

  // ───── Primitivas interrumpibles ─────
  check() { if (this.step.signal.aborted) throw new Interrupt(this.pending); }

  sleep(ms) {
    this.check();
    const { signal } = this.step;
    return new Promise((res, rej) => {
      const t = setTimeout(() => { signal.removeEventListener('abort', stop); res(); }, ms);
      const stop = () => { clearTimeout(t); rej(new Interrupt(this.pending)); };
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  async say(text) {
    this.check();
    this.set({ mode: 'speaking', line: text });
    this.audio.setDuck('speaking');
    const { signal } = this.step;
    const skip = this.skip = new AbortController();
    const link = () => skip.abort();
    signal.addEventListener('abort', link, { once: true });
    try { await this.speaker.speak(text, { signal: skip.signal }); } catch (e) { if (e.name !== 'AbortError') throw e; } finally { signal.removeEventListener('abort', link); this.skip = null; }
    this.check();
    this.set({ mode: 'idle' });
    this.audio.setDuck('full');
  }

  line(key, vars = {}) { return this.host(key, { n: this.name, ...vars }); }

  // ───── Reloj ─────
  startClock() {
    if (this.clock) return;
    let last = performance.now();
    this.set({ clockOn: true });
    this.clock = setInterval(() => {
      const now = performance.now();
      const before = this.state.timeLeft;
      const left = Math.max(0, before - (now - last));
      last = now;
      const sec = Math.ceil(left / 1000);
      if (sec !== Math.ceil(before / 1000)) {
        if (left > 0 && sec <= 10) this.audio.sfx(sec <= 5 ? 'tock' : 'tick');
        if (left <= TENSION_AT) this.audio.playMusic('tension', { fade: 1 });
      }
      this.set({ timeLeft: left });
      if (left <= 0) { this.stopClock(); this.onClock?.('timeout'); }
      else if (left <= 10000 && !this.warned.t10) this.onClock?.('t10');
    }, 50);
  }

  stopClock() { if (!this.clock) return; clearInterval(this.clock); this.clock = null; this.set({ clockOn: false }); }

  /**
   * Abre el turno: micrófono + teclado + botones. Resuelve con lo que devuelva `decide`.
   *  decide({alts, final, conf, typed}) → valor (cierra el turno) | undefined (sigue escuchando)
   *  commands: { nombre: () => valor }
   */
  async awaitInput({ decide, commands, timed = false }) {
    this.check();
    const { signal } = this.step;
    // Colchón para que la cola de la voz y la reverberación no entren al micrófono.
    if (this.state.micOn) { this.audio.setDuck('listening'); await this.sleep(220); }
    this.set({ heard: '', hint: '', mode: this.state.micOn ? 'opening' : 'typing' });

    return new Promise((resolve, reject) => {
      let close = null; let stab = []; let silences = 0; let interim = ''; let grace; let done = false;
      const clearStab = () => { stab.forEach(clearTimeout); stab = []; };
      const finish = (fn, v) => {
        if (done) return; done = true;
        clearStab(); clearTimeout(grace); close?.(); if (timed) this.stopClock();
        signal.removeEventListener('abort', abort);
        this.typed = this.turn = this.onClock = this.reopen = null;
        fn(v);
      };
      const abort = () => finish(reject, new Interrupt(this.pending));
      const offer = (input) => {
        const v = decide(input);
        if (v !== undefined) finish(resolve, v);
        return v !== undefined;
      };
      const listening = () => { if (done) return; this.set({ mode: 'listening' }); if (timed && this.state.timeLeft > 0) this.startClock(); };

      const openMic = () => {
        close?.(); close = null; clearStab(); interim = '';
        if (!this.state.micOn) {
          this.audio.setDuck('full'); this.set({ mode: 'typing' }); if (timed) this.startClock(); return;
        }
        this.audio.setDuck('listening');
        close = this.listener.open({
          onReady: () => { if (!interim) listening(); },
          onInterim: (text) => {
            interim = text; clearStab();
            this.set({ heard: text, hint: '' });
            listening();
            stab = [
              setTimeout(() => offer({ alts: [text], final: false }), STABLE_ACCEPT),
              setTimeout(() => { if (!done) { this.set({ mode: 'processing' }); if (timed) this.stopClock(); } }, STABLE_THINK),
              setTimeout(() => { if (!offer({ alts: [text], final: true, conf: 0.7 })) { interim = ''; listening(); } }, STABLE_FINAL),
            ];
          },
          onFinal: (alts, conf) => {
            interim = ''; clearStab();
            this.set({ heard: alts[0], mode: 'processing' });
            if (!offer({ alts, final: true, conf })) {
              if (timed && this.state.timeLeft <= 0) finish(resolve, { type: 'timeout' }); else listening();
            }
          },
          onSilence: () => {
            this.set({ hint: 'No escucho nada. Hablá cerca del micrófono o escribí la respuesta.' });
            if (++silences === 2) offer({ silence: true });
          },
          onFatal: (why) => { close = null; if (!done && !offer({ micFail: why })) { this.set({ micOn: false, micError: why }); openMic(); } },
        });
      };

      this.typed = (text) => { this.set({ heard: text }); offer({ alts: [text], final: true, typed: true, conf: 1 }); };
      this.turn = (name) => { if (!commands[name]) return false; finish(resolve, commands[name]()); return true; };
      this.reopen = openMic;
      this.onClock = (ev) => {
        if (ev === 't10') { if (!interim) finish(resolve, { type: 't10' }); return; }
        // Tiempo agotado a mitad de una palabra: se espera un instante a que termine de transcribirse.
        if (!interim) finish(resolve, { type: 'timeout' });
        else { this.set({ mode: 'processing' }); grace = setTimeout(() => { if (!offer({ alts: [interim], final: true, conf: 0.7, last: true })) finish(resolve, { type: 'timeout' }); }, 1500); }
      };
      signal.addEventListener('abort', abort, { once: true });
      if (this.queued) { const q = this.queued; this.queued = null; this.typed(q); if (done) return; }
      if (this.queuedCmd) { const c = this.queuedCmd; this.queuedCmd = null; if (this.turn(c)) return; }
      openMic();
    });
  }

  // ───── Guion de la partida ─────
  async run() {
    const steps = { intro: () => this.intro(), playing: () => this.playLetter() };
    while (!this.disposed && this.state.phase !== 'finished') {
      this.step = new AbortController();
      try {
        await steps[this.state.phase]();
      } catch (e) {
        if (!(e instanceof Interrupt)) throw e;
        await this.handle(e.reason);
      }
    }
  }

  async handle(reason) {
    this.stopClock();
    this.queued = this.queuedCmd = null;
    this.set({ reading: false, flash: null });
    let next = reason;
    // Pausa y confirmación pueden encadenarse; cada una se resuelve antes de volver al juego.
    let back = null;
    while (!this.disposed && next) {
      this.step = new AbortController();
      try {
        if (next === 'pause') next = await this.pauseScreen(back === 'pause');
        else if (next === 'confirm') { const end = await this.confirmScreen(); next = end ? 'end' : back; }
        else if (next === 'end') { next = null; await this.finish('ended'); }
        else next = null;
        if (next === 'confirm') back = 'pause';
      } catch (e) {
        if (!(e instanceof Interrupt)) throw e;
        next = e.reason === 'repeat' ? next : e.reason;
        if (next === 'confirm' && this.state.paused) back = 'pause';
      }
    }
    if (!this.disposed) this.set({ paused: false, confirming: false });
  }

  async intro() {
    this.audio.playMusic('intro');
    if (!this.introStage) { await this.sleep(1600); this.introStage = 1; }
    if (this.introStage === 1) { this.introStage = 2; await this.say(this.line('welcome')); }
    if (this.introStage === 2) {
      this.introStage = 3;
      if (this.config.rules !== false) await this.say(this.line(this.state.micOn ? 'rules' : 'rulesKeyboard', { t: spokenTime(this.config.seconds) }));
    }
    this.speaker.prefetch?.(questionSpeech(this.state.letters[0].q));
    await this.say(this.line('go'));
    this.audio.stopMusic(0.8);
    this.set({ phase: 'playing' });
  }

  nextIndex() {
    const { letters, index } = this.state; const n = letters.length;
    for (let k = 1; k <= n; k++) {
      const i = (index + k + n) % n;
      if (letters[i].status === 'idle' || letters[i].status === 'passed') return i;
    }
    return -1;
  }

  async playLetter() {
    // `current` queda fija si hubo una pausa a mitad de la letra: se retoma la misma pregunta.
    if (this.current == null) {
      const i = this.nextIndex();
      if (i < 0) return this.finish('complete');
      const lap = i <= this.state.index;
      this.current = i;
      this.set({ index: i, heard: '', hint: '', flash: null, showClue: false, line: '', lap: this.state.lap + (lap ? 1 : 0) });
      this.audio.playMusic(this.tense ? 'tension' : 'suspense');
      this.audio.sfx('transition');
      this.asked = { repeats: 0, silence: false };
      await this.sleep(420);
      if (lap) await this.say(this.open === 1 ? this.line('lapOne') : this.line('lap', { c: this.open }));
    }
    const i = this.current;
    const { q } = this.state.letters[i];
    this.audio.playMusic(this.tense ? 'tension' : 'suspense');
    await this.warnings();
    const up = this.state.letters[(i + 1) % 27]?.q;
    if (up) this.speaker.prefetch?.(questionSpeech(up));
    await this.readQuestion(q);

    const known = knownAnswers(BANK, q);
    for (;;) {
      const r = await this.awaitInput({ timed: true, decide: (x) => this.decideAnswer(x, q, known), commands: {
        pass: () => ({ type: 'pass' }), repeat: () => ({ type: 'repeat' }),
      } });
      if (r.type === 'cmd') this.interrupt(r.name);
      this.check();
      if (r.type === 'timeout') return this.finish('time');
      if (r.type === 'answer') return this.resolve(i, r.ok, r.text);
      if (r.type === 'pass') return this.resolvePass(i);
      if (r.type === 'repeat') await this.readQuestion(q);
      if (r.type === 't10') await this.warnings();
      if (r.type === 'say') await this.say(this.line(r.key));
      if (r.type === 'micFail') { this.set({ micOn: false, micError: r.why }); await this.say(this.line('micFail')); }
    }
  }

  async readQuestion(q) {
    this.set({ reading: true, showClue: true, heard: '', hint: '' });
    try { await this.say(questionSpeech(q)); } finally { this.set({ reading: false }); }
  }

  async warnings() {
    const { timeLeft } = this.state;
    if (timeLeft <= 10000 && !this.warned.t10) {
      this.warned.t10 = this.warned.t30 = true;
      if (timeLeft > 3000) await this.say(this.line('t10'));
    } else if (timeLeft <= 30000 && timeLeft > 15000 && !this.warned.t30) {
      this.warned.t30 = true;
      await this.say(this.line('t30'));
    }
  }

  decideAnswer({ alts, final, conf = 1, typed, silence, micFail, last }, q, known) {
    if (micFail) return { type: 'micFail', why: micFail };
    if (silence) { if (this.asked.silence) return undefined; this.asked.silence = true; return { type: 'say', key: 'silence' }; }
    // Primero la respuesta: así un comando nunca pisa a una respuesta válida.
    const verdict = final ? judgeAll(alts, q, known) : judge(alts[0], q, known);
    if (verdict === 'correct') return { type: 'answer', ok: true, text: alts[0] };
    for (const t of final ? alts.slice(0, 3) : alts) {
      const c = parseCommand(t, ['pass', 'repeat', 'pause', 'end']);
      if (c === 'pass' || c === 'repeat') return { type: c };
      if (c === 'pause') return { type: 'cmd', name: 'pause' };
      if (c === 'end') return { type: 'cmd', name: 'confirm' };
    }
    if (!final || verdict === 'empty') return undefined;
    if (!typed && !last && this.asked.repeats < 2) {
      if (verdict === 'extra') { this.asked.repeats++; return { type: 'say', key: 'extra' }; }
      // Chrome informa confianza 0 cuando no la calcula: solo cuenta si es un valor real y bajo.
      if (this.asked.repeats < 1 && (verdict === 'near' || (conf > 0 && conf < 0.45))) { this.asked.repeats++; return { type: 'say', key: 'unclear' }; }
    }
    return { type: 'answer', ok: false, text: alts[0] };
  }

  async resolve(i, ok, text) {
    const { q } = this.state.letters[i];
    // El resultado se asienta antes de anunciarlo: una pausa durante el festejo no lo altera.
    this.current = null;
    this.setLetter(i, { status: ok ? 'correct' : 'wrong', given: text });
    this.set({ flash: { ok, answer: q.answer, id: Date.now() }, heard: text });
    this.audio.setDuck('full');
    this.audio.sfx(ok ? 'correct' : 'wrong');
    this.streak = ok ? this.streak + 1 : 0;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (this.open === 0) { await this.sleep(900); return; }
    await this.sleep(ok ? 380 : 520);
    const streak = ok && this.streak >= 5 && this.streak % 5 === 0;
    await this.say(ok ? this.line(streak ? 'streak' : 'correct', { r: q.answer, c: this.streak }) : this.line('wrong', { r: q.answer }));
  }

  async resolvePass(i) {
    this.current = null;
    this.setLetter(i, { status: 'passed' });
    this.streak = 0;
    this.set({ flash: { pass: true, id: Date.now() } });
    this.audio.setDuck('full');
    this.audio.sfx('pass');
    await this.sleep(420);
    // Con el reloj apretado, el presentador no se demora en comentarios.
    if (!this.tense) await this.say(this.line('pass'));
  }

  // ───── Pausa y confirmación ─────
  menuInput(map) {
    const commands = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, () => v]));
    return this.awaitInput({ commands, decide: (x) => {
      for (const t of x.alts || []) { const c = parseCommand(t, Object.keys(map)); if (c) return map[c]; }
      return undefined;
    } });
  }

  async pauseScreen(silent) {
    this.set({ paused: true, confirming: false });
    this.audio.stopMusic(0.5);
    if (!silent) await this.say(this.line(this.state.micOn ? 'pause' : 'pauseKeyboard'));
    const r = await this.menuInput({ resume: 'resume', end: 'confirm' });
    if (r === 'confirm') return 'confirm';
    this.set({ paused: false });
    if (this.state.phase === 'playing') await this.say(this.line('resume'));
    return null;
  }

  async confirmScreen() {
    this.set({ confirming: true });
    await this.say(this.line(this.state.micOn ? 'confirm' : 'confirmKeyboard'));
    const r = await this.menuInput({ yes: 'yes', no: 'no', resume: 'no' });
    this.set({ confirming: false });
    return r === 'yes';
  }

  // ───── Final ─────
  async finish(reason) {
    this.stopClock();
    const correct = this.count('correct'); const wrong = this.count('wrong');
    const { letters, timeLeft } = this.state;
    const result = {
      date: new Date().toISOString(), name: this.name, reason,
      correct, wrong, unanswered: letters.length - correct - wrong,
      seconds: this.config.seconds, used: Math.round((this.total - timeLeft) / 1000),
      level: this.config.level, streak: this.bestStreak,
    };
    result.record = correct > 0 && beats(result, this.best);
    this.onFinish?.(result, letters);
    this.audio.stopMusic(0.3);
    if (reason === 'time') {
      this.set({ flash: { time: true, id: Date.now() } });
      this.audio.setDuck('full'); this.audio.sfx('timeup');
      await this.quiet(async () => { await this.sleep(1300); await this.say(this.line('timeup')); });
      if (this.disposed) return;
    }
    this.step = new AbortController();
    this.set({ phase: 'finished', result, flash: null, paused: false, confirming: false, line: '' });
    const won = reason === 'complete' && correct >= 14;
    this.audio.setDuck('full');
    this.audio.sfx('reveal');
    this.audio.playMusic(won || result.record ? 'victory' : 'closing');
    await this.quiet(async () => {
      await this.sleep(won ? 3200 : 1700);
      const c = spokenScore(correct);
      const key = correct === letters.length ? 'perfect' : reason === 'complete' && correct >= 20 ? 'complete' : correct >= 20 ? 'great' : correct >= 10 ? 'good' : 'low';
      await this.say(this.line(key, { c }));
      if (result.record && this.best) await this.say(this.line('record'));
      if (won || result.record) await this.sleep(2500);
      this.audio.playMusic('closing', { fade: 1.5 });
      await this.say(this.line('bye'));
    });
    this.set({ mode: 'idle', closed: true });
  }

  /** Tramo final: si algo lo corta no hay nada que retomar. */
  async quiet(fn) { try { await fn(); } catch (e) { if (!(e instanceof Interrupt)) throw e; } }
}

/** Récord: más aciertos; a igualdad, menos errores; después, menos tiempo. */
export function beats(a, b) {
  if (!b) return true;
  return a.correct !== b.correct ? a.correct > b.correct : a.wrong !== b.wrong ? a.wrong < b.wrong : a.used < b.used;
}
