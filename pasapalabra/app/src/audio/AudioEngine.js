// Toda la música y los efectos se sintetizan en vivo con Web Audio: son composiciones
// originales del juego, sin samples ni archivos externos.

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { music: 0.5, sfx: 0.7, voice: 1 };
    this.duckMode = 'full';
    this.headphones = false;
    this.track = null;
  }

  /** Debe llamarse desde un gesto del usuario (política de autoplay de los navegadores). */
  async unlock() {
    if (!this.ctx) this.build();
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => {});
    return this.ctx.state === 'running';
  }

  build() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.release.value = 0.2;
    comp.connect(ctx.destination);
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.master = comp;
    const makeup = gain(1.8, comp);
    this.musicVol = gain(this.vol.music ** 2, makeup);
    this.duck = gain(1, this.musicVol);
    this.sfxVol = gain(this.vol.sfx ** 2, comp);
    this.sfxDuck = gain(1, this.sfxVol);
    this.voiceVol = gain(this.vol.voice ** 2, comp);
    this.voiceMeter = ctx.createAnalyser();
    this.voiceMeter.fftSize = 512;
    this.voiceMeter.connect(this.voiceVol);

    // Reverberación de «estudio»: respuesta al impulso generada con ruido que decae.
    const len = ctx.sampleRate * 1.8;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    const conv = () => { const n = ctx.createConvolver(); n.buffer = ir; return n; };
    const rvM = conv(); rvM.connect(gain(0.35, this.duck)); this.musicVerb = rvM;
    const rvS = conv(); rvS.connect(gain(0.3, this.sfxDuck)); this.sfxVerb = rvS;

    const nb = this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.applyDuck(0);
  }

  setVolume(kind, v) {
    this.vol[kind] = v;
    if (!this.ctx) return;
    // Curva cuadrática: el recorrido del control se percibe más parejo.
    this[`${kind}Vol`].gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.03);
  }

  setHeadphones(on) { this.headphones = on; this.applyDuck(); }

  /** 'full' | 'speaking' (habla el presentador) | 'listening' (micrófono abierto en juego)
   *  | 'standby' (micrófono esperando «empezar» en los menús) | 'off' */
  setDuck(mode) { if (mode !== this.duckMode) { this.duckMode = mode; this.applyDuck(); } }

  applyDuck(tc = this.duckMode === 'full' ? 0.35 : 0.06) {
    if (!this.ctx) return;
    // Con parlantes la música se silencia por completo mientras se escucha al jugador;
    // con auriculares no llega al micrófono y puede quedar de fondo.
    const m = { full: 1, speaking: 0.22, listening: this.headphones ? 0.3 : 0, standby: this.headphones ? 0.6 : 0.12, off: 0 }[this.duckMode];
    const s = { full: 1, speaking: 0.7, listening: this.headphones ? 0.6 : 0.25, standby: 1, off: 1 }[this.duckMode];
    const t = this.ctx.currentTime;
    for (const [node, v] of [[this.duck, m], [this.sfxDuck, s]]) {
      node.gain.cancelScheduledValues(t);
      if (tc) node.gain.setTargetAtTime(v, t, tc); else node.gain.setValueAtTime(v, t);
    }
  }

  // ───────────── Instrumentos ─────────────
  tone(out, { f, t, d, g = 0.2, type = 'sawtooth', a = 0.01, r = 0.08, cut, cutTo, q = 1, det = 0, to, verb }) {
    const { ctx } = this;
    const o = ctx.createOscillator(); o.type = type; o.detune.value = det;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(g, t + a);
    e.gain.setValueAtTime(g, Math.max(t + a, t + d - r));
    e.gain.linearRampToValueAtTime(0.0001, t + d + 0.02);
    let node = o;
    if (cut) {
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = q;
      fl.frequency.setValueAtTime(cut, t);
      if (cutTo) fl.frequency.exponentialRampToValueAtTime(cutTo, t + d);
      o.connect(fl); node = fl;
    }
    node.connect(e); e.connect(out);
    if (verb) e.connect(verb);
    o.start(t); o.stop(t + d + 0.05);
  }

  pluck(out, m, t, g, verb, d = 0.5, type = 'triangle') {
    const { ctx } = this;
    for (const [mul, amp] of [[1, 1], [4, 0.18]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz(m) * mul;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0.0001, t);
      e.gain.linearRampToValueAtTime(g * amp, t + 0.004);
      e.gain.exponentialRampToValueAtTime(0.0001, t + d / (mul > 1 ? 3 : 1));
      o.connect(e); e.connect(out); if (verb) e.connect(verb);
      o.start(t); o.stop(t + d + 0.02);
    }
  }

  noise(out, { t, d, g = 0.2, type = 'highpass', f = 6000, to, q = 1, a = 0.002, verb }) {
    const { ctx } = this;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + d);
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.linearRampToValueAtTime(g, t + a);
    e.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl); fl.connect(e); e.connect(out); if (verb) e.connect(verb);
    s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
  }

  drum(out, t, g = 0.8, f = 130, d = 0.32, verb) { this.tone(out, { f, to: 42, t, d, g, type: 'sine', a: 0.003, r: d * 0.8, verb }); }

  brass(out, notes, t, d, g, verb) {
    for (const m of notes) for (const det of [-7, 6])
      this.tone(out, { f: hz(m), t, d, g: g / notes.length, det, a: 0.03, r: 0.1, cut: 700, cutTo: 2600, verb });
  }

  pad(out, notes, t, d, g, verb, cut = 900) {
    for (const m of notes) for (const det of [-9, 8])
      this.tone(out, { f: hz(m), t, d, g: g / notes.length, det, a: d * 0.25, r: d * 0.3, cut, verb });
  }

  // ───────────── Partituras (una función por semicorchea) ─────────────
  scores = {
    // Cortina de presentación: fanfarria en do menor que abre a mi bemol mayor.
    intro: { bpm: 126, len: 128, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16;
      const ch = [[48, 55, 60, 63], [44, 56, 60, 63], [51, 58, 63, 67], [46, 58, 62, 65]][bar % 4];
      const full = bar >= 2;
      if (i % 4 === 0) this.drum(o, t, full ? 0.55 : 0.4);
      if (i === 4 || i === 12) this.noise(o, { t, d: 0.18, g: 0.22, type: 'bandpass', f: 1800, verb: v });
      if (i % 2 === 0) this.noise(o, { t, d: 0.05, g: i % 4 ? 0.09 : 0.05 });
      if (i % 2 === 0) this.tone(o, { f: hz(ch[0] - 12 + (i % 8 === 6 ? 12 : 0)), t, d: b * 1.7, g: 0.2, cut: 500, q: 4 });
      if (i === 0) this.pad(o, ch, t, b * 16, 0.14, v);
      if ([0, 3, 6, 10, 12].includes(i)) this.brass(o, ch.slice(1).map((n) => n + (bar % 4 === 3 && i > 8 ? 14 : 12)), t, b * (i === 12 ? 3.5 : 1.6), 0.24, v);
      const lead = { 4: [75, 0, 0, 74, 0, 0, 72, 0, 70, 0, 0, 0, 67, 0, 70, 0], 5: [72, 0, 0, 70, 0, 0, 68, 0, 72, 0, 0, 0, 0, 0, 0, 0], 6: [75, 0, 0, 74, 0, 0, 75, 0, 79, 0, 0, 0, 77, 0, 75, 0], 7: [77, 0, 0, 79, 0, 0, 82, 0, 0, 0, 0, 0, 0, 0, 0, 0] }[bar];
      if (lead?.[i]) this.tone(o, { f: hz(lead[i]), t, d: b * 3, g: 0.1, type: 'square', cut: 2600, verb: v });
    } },
    // Sala de espera: versión contenida de la cortina.
    lobby: { bpm: 104, len: 128, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16;
      const ch = [[48, 60, 63, 67], [44, 60, 63, 68], [51, 58, 63, 67], [46, 58, 62, 65]][bar % 4];
      if (i === 0) this.pad(o, ch, t, b * 16, 0.2, v, 700);
      if (i === 0 || i === 7 || i === 10) this.tone(o, { f: hz(ch[0] - 12), t, d: b * 2.5, g: 0.24, type: 'triangle' });
      if (i === 0 || i === 8) this.drum(o, t, 0.3, 90);
      if (i % 4 === 2) this.noise(o, { t, d: 0.05, g: 0.05 });
      const arp = [1, 2, 3, 2, 1, 3, 2, 3]; if (i % 2 === 0) this.pluck(o, ch[arp[i / 2]] + 12, t, 0.09, v);
    } },
    // Suspenso durante la partida: pulso grave, marimba y colchón en re menor.
    suspense: { bpm: 96, len: 256, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16;
      const ch = [[38, 62, 65, 69], [38, 62, 65, 69], [34, 58, 62, 65], [34, 58, 62, 65], [31, 58, 62, 67], [31, 58, 62, 67], [33, 57, 61, 64], [33, 57, 61, 67]][bar % 8];
      if (i === 0) this.pad(o, ch.slice(1).map((n) => n - 12), t, b * 16, 0.17, v, 520);
      if (i % 2 === 0) this.tone(o, { f: hz(ch[0] + (i === 14 ? 12 : 0)), t, d: b * 1.2, g: i % 8 ? 0.15 : 0.26, cut: 260, q: 5 });
      if (i === 0 || i === 3) this.drum(o, t, i ? 0.25 : 0.42, 75, 0.35, v);
      if (i % 4 === 0) this.noise(o, { t, d: 0.03, g: 0.06, f: 8000 });
      if (bar >= 4 && [2, 5, 8, 11, 14].includes(i)) this.pluck(o, ch[1 + (i + bar) % 3] + 12, t, 0.1, v);
      if (bar % 4 === 3 && i === 8) this.noise(o, { t, d: b * 8, a: b * 7, g: 0.05, type: 'bandpass', f: 800, to: 5000, verb: v });
    } },
    // Últimos segundos: ostinato de semitono y latidos.
    tension: { bpm: 144, len: 64, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16; const up = bar;
      this.tone(o, { f: hz((i % 4 === 2 ? 63 : 62) + up), t, d: b * 0.8, g: 0.12, cut: 1600 });
      if (i % 4 === 0) this.tone(o, { f: hz(38 + up), t, d: b * 3, g: 0.24, cut: 380, q: 4 });
      if (i % 8 === 0 || i % 8 === 3) this.drum(o, t, i % 8 ? 0.4 : 0.65, 85, 0.3, v);
      if (i % 2 === 0) this.noise(o, { t, d: 0.03, g: 0.08 });
      if (i === 0) this.pad(o, [50 + up, 56 + up, 59 + up], t, b * 16, 0.13, v, 1200);
    } },
    // Victoria: fanfarria en do mayor.
    victory: { bpm: 132, len: 128, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16;
      const ch = [[48, 60, 64, 67], [53, 60, 65, 69], [55, 59, 62, 67], [48, 60, 64, 72], [57, 60, 64, 69], [53, 60, 65, 69], [55, 62, 67, 71], [48, 64, 67, 72]][bar];
      if (i % 4 === 0) this.drum(o, t, 0.6);
      if (i === 4 || i === 12 || (bar % 4 === 3 && i > 11)) this.noise(o, { t, d: 0.16, g: 0.24, type: 'bandpass', f: 2000, verb: v });
      if (bar % 4 === 0 && i === 0) this.noise(o, { t, d: 1.6, g: 0.16, f: 5000, verb: v });
      if (i % 2 === 0) { this.noise(o, { t, d: 0.05, g: 0.08 }); this.tone(o, { f: hz(ch[0] - 12 + (i % 4 ? 12 : 0)), t, d: b * 1.6, g: 0.2, cut: 600 }); }
      if ([0, 3, 6, 8, 11, 14].includes(i)) this.brass(o, ch.slice(1), t, b * 1.8, 0.24, v);
      const lead = [[72, 0, 72, 72, 76, 0, 79, 0, 84], [81, 0, 0, 79, 77, 0, 76, 0, 77], [79, 0, 79, 79, 83, 0, 86, 0, 83], [84], [81, 0, 81, 81, 84, 0, 88, 0, 84], [81, 0, 0, 84, 81, 0, 77, 0, 81], [83, 0, 83, 86, 83, 0, 79, 0, 83], [84]][bar][i];
      if (lead) this.brass(o, [lead], t, b * (bar % 4 === 3 ? 12 : 2.4), 0.13, v);
    } },
    // Cierre: despedida cálida en mi bemol mayor.
    closing: { bpm: 88, len: 128, step: (s, t, o, v, b) => {
      const bar = Math.floor(s / 16); const i = s % 16;
      const ch = [[39, 58, 63, 67], [36, 60, 63, 67], [44, 60, 63, 68], [46, 58, 62, 65]][bar % 4];
      if (i === 0) { this.pad(o, ch.slice(1), t, b * 16, 0.17, v, 800); this.tone(o, { f: hz(ch[0]), t, d: b * 7, g: 0.24, type: 'triangle' }); }
      if (i === 8) this.tone(o, { f: hz(ch[0] + 7), t, d: b * 6, g: 0.18, type: 'triangle' });
      if (i % 2 === 0) this.pluck(o, ch[1 + (i / 2) % 3] + (i > 7 ? 12 : 0), t, 0.13, v, 0.9);
      if (i === 4 || i === 12) this.noise(o, { t, d: 0.08, g: 0.05, f: 4000 });
      const lead = [[79, 0, 0, 0, 77, 0, 75], [74, 0, 75, 0, 0, 0, 72], [75, 0, 0, 0, 72, 0, 70], [70, 0, 0, 0, 74, 0, 77]][bar % 4][i];
      if (bar > 3 && lead) this.pluck(o, lead, t, 0.16, v, 1.4, 'sine');
    } },
  };

  playMusic(name, { fade = 0.8, once = false } = {}) {
    if (!this.ctx || this.track?.name === name) return;
    this.stopMusic(fade);
    const sc = this.scores[name]; const { ctx } = this;
    const out = ctx.createGain(); out.connect(this.duck);
    const verb = ctx.createGain(); verb.connect(this.musicVerb);
    const t0 = ctx.currentTime;
    for (const n of [out, verb]) { n.gain.setValueAtTime(0.0001, t0); n.gain.linearRampToValueAtTime(1, t0 + Math.min(fade, 0.6)); }
    const beat = 60 / sc.bpm / 4;
    const tr = this.track = { name, out, verb, step: 0, next: t0 + 0.06 };
    const tick = () => {
      if (tr.next < ctx.currentTime - 0.3) tr.next = ctx.currentTime + 0.05; // la pestaña estuvo suspendida
      while (tr.next < ctx.currentTime + 0.18) {
        if (once && tr.step >= sc.len) { clearInterval(tr.timer); if (this.track === tr) this.track = null; return; }
        sc.step(tr.step % sc.len, tr.next, out, verb, beat);
        tr.step++; tr.next += beat;
      }
    };
    tr.timer = setInterval(tick, 40); tick();
  }

  stopMusic(fade = 0.6) {
    const tr = this.track; if (!tr) return;
    this.track = null; clearInterval(tr.timer);
    const t = this.ctx.currentTime;
    for (const n of [tr.out, tr.verb]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0.0001, t, fade / 3); }
    setTimeout(() => { tr.out.disconnect(); tr.verb.disconnect(); }, fade * 1000 + 1500);
  }

  // ───────────── Efectos ─────────────
  sfx(name) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.01; const o = this.sfxDuck; const v = this.sfxVerb;
    ({
      correct: () => { [72, 76, 79, 84].forEach((m, i) => this.pluck(o, m, t + i * 0.07, 0.32, v, 0.8)); this.brass(o, [60, 64, 67], t + 0.21, 0.35, 0.18, v); },
      wrong: () => { for (const f of [98, 104, 139]) this.tone(o, { f, to: f * 0.8, t, d: 0.6, g: 0.14, cut: 1400, verb: v }); this.drum(o, t, 0.5, 90); },
      pass: () => { this.noise(o, { t, d: 0.4, a: 0.15, g: 0.22, type: 'bandpass', f: 500, to: 5000, q: 2, verb: v }); [67, 74, 79].forEach((m, i) => this.pluck(o, m, t + 0.08 + i * 0.08, 0.2, v)); },
      transition: () => { [62, 65, 69, 74].forEach((m, i) => this.pluck(o, m, t + i * 0.06, 0.16, v, 0.45)); this.drum(o, t + 0.26, 0.45, 80, 0.4, v); this.pad(o, [50, 57, 62], t + 0.2, 0.8, 0.12, v, 1400); },
      tick: () => this.pluck(o, 88, t, 0.2, null, 0.09, 'square'),
      tock: () => { this.pluck(o, 81, t, 0.3, v, 0.16, 'square'); this.drum(o, t, 0.35, 70, 0.2); },
      timeup: () => { for (const f of [110, 117, 165]) this.tone(o, { f, t, d: 1.5, g: 0.16, cut: 1800, verb: v }); this.drum(o, t, 0.8, 100, 0.8, v); },
      mic: () => this.pluck(o, 91, t, 0.1, null, 0.12, 'sine'),
      click: () => this.pluck(o, 79, t, 0.12, null, 0.08),
      reveal: () => { this.noise(o, { t, d: 1.1, a: 1, g: 0.16, type: 'bandpass', f: 300, to: 7000, verb: v }); this.brass(o, [60, 67, 72, 76], t + 1.05, 1.1, 0.3, v); this.drum(o, t + 1.05, 0.7, 110, 0.6, v); },
    })[name]?.();
  }

  /** Reproduce audio ya decodificado (voces de servicios externos) por el canal de voz. */
  playVoice(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer; src.connect(this.voiceMeter); src.start();
    return src;
  }

  voiceLevel() {
    const d = new Uint8Array(this.voiceMeter.fftSize);
    this.voiceMeter.getByteTimeDomainData(d);
    let m = 0; for (const x of d) m = Math.max(m, Math.abs(x - 128));
    return Math.min(1, m / 70);
  }
}
