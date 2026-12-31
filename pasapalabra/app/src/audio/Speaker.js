// Voz del presentador. Tres motores con la misma interfaz:
//  · 'browser'  → SpeechSynthesis (voces del sistema y del navegador)
//  · 'claude'   → voz natural disponible solo cuando el juego corre como artifact de claude.ai
//  · 'eleven'   → ElevenLabs con la clave del usuario (localhost / HTTPS propio)
// Si un motor remoto falla, la frase se dice igual con la voz del navegador.

const abortError = () => new DOMException('Voz interrumpida', 'AbortError');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const FEMALE = /elena|paulina|m[oó]nica|sabina|helena|laura|dalia|elvira|google|female|mujer|luciana|marisol|ximena|abril|isabela|camila|salom[eé]|catalina|valentina|angelica|francisca|soledad|karla|paloma/i;
const MALE = /tom[aá]s|diego|jorge|juan|ra[uú]l|pablo|carlos|[aá]lvaro|\bmale|hombre|gonzalo|mateo|lorenzo|andr[eé]s|enrique|miguel|alonso|gerardo|liberto|cecilio|eddy|reed|rocko|grandpa/i;

export function voiceGender(name) { return MALE.test(name) && !/female/i.test(name) ? 'm' : FEMALE.test(name) ? 'f' : 'm'; }

export function voiceScore(v) {
  const lang = v.lang.replace('_', '-').toLowerCase();
  if (!lang.startsWith('es')) return -1;
  const natural = /natural|neural|online|premium|enhanced|mejorada|siri/i.test(v.name);
  let s = { 'es-ar': 100, 'es-uy': 90, 'es-419': 60, 'es-us': 58, 'es-mx': 55, 'es-cl': 50, 'es-co': 52, 'es-es': 35 }[lang] ?? 45;
  if (natural) s += 40;
  if (/google/i.test(v.name)) s += 25;
  if (/eloquence|compact|espeak|eddy|flo\b|grandma|grandpa|reed|rocko|sandy|shelley/i.test(v.name)) s -= 50;
  return s;
}

export class Speaker {
  constructor(audio) {
    this.audio = audio;
    this.synth = window.speechSynthesis || null;
    this.voices = [];
    this.listeners = new Set();
    this.opts = { engine: 'browser', voiceURI: '', rate: 1.05, volume: 1, elevenKey: '', elevenVoice: '' };
    this.cache = new Map();
    this.speaking = false;
    this.problem = '';
    this.claude = null;
    if (this.synth) {
      const load = () => {
        this.voices = this.synth.getVoices().filter((v) => voiceScore(v) >= 0).sort((a, b) => voiceScore(b) - voiceScore(a));
        this.emit();
      };
      load();
      this.synth.addEventListener?.('voiceschanged', load);
    }
    window.claude?.use?.('tts').then((t) => { this.claude = t; if (t) this.emit(); }).catch(() => {});
  }

  /** Dentro de un artifact la red está bloqueada: ElevenLabs no es una opción ahí. */
  static get sandboxed() { return Boolean(window.claude?.use); }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  configure(o) { Object.assign(this.opts, o); }

  get voice() { return this.voices.find((v) => v.voiceURI === this.opts.voiceURI) || this.voices[0] || null; }

  get gender() {
    if (this.opts.engine === 'eleven') return this.opts.elevenGender || 'm';
    if (this.opts.engine === 'claude') return 'f';
    return this.voice ? voiceGender(this.voice.name) : 'm';
  }

  /** Resuelve cuando terminó de sonar; rechaza con AbortError si se corta. */
  async speak(text, { signal } = {}) {
    const clean = text.replace(/[«»]/g, '').replace(/…/g, '...');
    if (signal?.aborted) throw abortError();
    this.speaking = true; this.problem = ''; this.emit();
    try {
      await this.beforeSpeak?.(); // garantía de fondo: nunca se habla con el micrófono abierto
      if (signal?.aborted) throw abortError();
      const { engine, elevenKey, elevenVoice } = this.opts;
      if (engine !== 'browser') {
        try {
          if (engine === 'eleven' && elevenKey && elevenVoice) return await this.speakEleven(clean, signal);
          if (engine === 'claude' && this.claude) return await this.speakClaude(clean, signal);
        } catch (e) {
          if (e.name === 'AbortError' || signal?.aborted) throw abortError();
          this.problem = engine === 'eleven'
            ? `ElevenLabs no respondió (${e.message}). Sigo con la voz del navegador.`
            : 'La voz natural no está disponible en este momento. Sigo con la voz del navegador.';
        }
      }
      await this.speakBrowser(clean, signal);
    } finally { this.speaking = false; this.emit(); }
  }

  // ───── SpeechSynthesis ─────
  async speakBrowser(text, signal) {
    // Chrome corta en silencio los enunciados largos de las voces remotas: se parte por oraciones.
    const chunks = text.match(/[^.!?]+(?:[.!?]+["”]?|$)(?:\s|$)*/g)?.map((s) => s.trim()).filter(Boolean) || [text];
    const merged = [];
    for (const c of chunks) {
      const last = merged[merged.length - 1];
      if (last && (last + c).length < 160) merged[merged.length - 1] = `${last} ${c}`; else merged.push(c);
    }
    if (!this.synth || !this.voices.length) {
      // Sin voces en español instaladas: se da tiempo a leer el texto en pantalla.
      this.problem = 'Este navegador no tiene voces en español. El presentador se muestra solo con texto.';
      return this.pause(500 + text.length * 45, signal);
    }
    if (this.synth.speaking || this.synth.pending) { this.synth.cancel(); await wait(60); }
    for (const c of merged) {
      const ok = await this.utter(c, this.voice, signal);
      if (!ok) { // la voz remota no arrancó (sin conexión): probar con una local
        const local = this.voices.find((v) => v.localService && v !== this.voice);
        if (local) await this.utter(c, local, signal); else await this.pause(c.length * 45, signal);
      }
    }
  }

  utter(text, voice, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(abortError());
      const u = this.current = new SpeechSynthesisUtterance(text); // la referencia evita que Chrome lo recolecte
      u.voice = voice; u.lang = voice.lang; u.rate = this.opts.rate; u.volume = this.opts.volume; u.pitch = 1.02;
      let started = false; let timer;
      const done = (fn, v) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); u.onend = u.onerror = u.onstart = null; fn(v); };
      const stop = () => { this.synth.cancel(); done(reject, abortError()); };
      const guard = (ms) => { clearTimeout(timer); timer = setTimeout(() => { this.synth.cancel(); done(resolve, started); }, ms); };
      u.onstart = () => { started = true; guard(3000 + (text.length * 130) / this.opts.rate); };
      u.onend = () => done(resolve, true);
      u.onerror = () => done(resolve, started);
      signal?.addEventListener('abort', stop);
      guard(5000);
      this.synth.resume();
      this.synth.speak(u);
    });
  }

  pause(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
      const stop = () => { clearTimeout(t); reject(abortError()); };
      if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    });
  }

  // ───── Voz natural de claude.ai ─────
  async speakClaude(text, signal) {
    const stop = () => this.claude.stop();
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const rate = Math.min(1.5, Math.max(0.7, this.opts.rate));
      await this.claude.speak(text, { language: 'es', rate });
    } catch (e) {
      if (signal?.aborted) throw abortError();
      throw e instanceof Error ? e : new Error(e?.code || 'error');
    } finally { signal?.removeEventListener('abort', stop); }
  }

  // ───── ElevenLabs ─────
  async elevenVoices(key) {
    const r = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': key } });
    if (!r.ok) throw new Error(r.status === 401 ? 'la clave no es válida' : `error ${r.status}`);
    const { voices } = await r.json();
    return voices.map((v) => ({ id: v.voice_id, name: v.name, accent: v.labels?.accent || '', gender: v.labels?.gender === 'female' ? 'f' : 'm' }));
  }

  fetchEleven(text) {
    const { elevenKey, elevenVoice } = this.opts;
    const id = `${elevenVoice}|${text}`;
    if (!this.cache.has(id)) {
      const p = (async () => {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
        try {
          const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(elevenVoice)}?output_format=mp3_44100_128`, {
            method: 'POST', signal: ctl.signal,
            headers: { 'xi-api-key': elevenKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text, model_id: 'eleven_flash_v2_5', language_code: 'es',
              voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true },
            }),
          });
          if (!r.ok) throw new Error(`error ${r.status}`);
          return await this.audio.ctx.decodeAudioData(await r.arrayBuffer());
        } catch (e) { throw e.name === 'AbortError' ? new Error('tardó demasiado') : e; } finally { clearTimeout(t); }
      })();
      this.cache.set(id, p);
      p.catch(() => this.cache.delete(id));
      if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value);
    }
    return this.cache.get(id);
  }

  /** Pide por adelantado el audio de la próxima pregunta para que no haya espera. */
  prefetch(text) {
    if (this.opts.engine === 'eleven' && this.opts.elevenKey && this.opts.elevenVoice && this.audio.ctx) this.fetchEleven(text.replace(/[«»]/g, '').replace(/…/g, '...')).catch(() => {});
  }

  async speakEleven(text, signal) {
    const buffer = await Promise.race([this.fetchEleven(text), new Promise((_, rej) => signal?.addEventListener('abort', () => rej(abortError()), { once: true }))]);
    if (signal?.aborted) throw abortError();
    await new Promise((resolve, reject) => {
      const src = this.audio.playVoice(buffer);
      const stop = () => { src.onended = null; src.stop(); reject(abortError()); };
      src.onended = () => { signal?.removeEventListener('abort', stop); resolve(); };
      signal?.addEventListener('abort', stop, { once: true });
    });
  }
}
