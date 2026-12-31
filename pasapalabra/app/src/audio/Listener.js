// Reconocimiento de voz real con la Web Speech API. Mantiene la escucha abierta
// reiniciando la sesión cuando Chrome la corta por silencio, y nunca entrega
// resultados después de cerrarse (así el presentador jamás se escucha a sí mismo).

const LANGS = ['es-AR', 'es-419', 'es-ES'];

export class Listener {
  constructor() { this.lang = 0; this.closing = Promise.resolve(); }

  static get supported() { return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition); }

  /**
   * Abre el micrófono. Callbacks:
   *  onReady()                       el micrófono está efectivamente captando
   *  onInterim(texto)                transcripción parcial
   *  onFinal([alternativas], conf)   transcripción definitiva
   *  onSilence()                     pasó un rato sin que nadie hable
   *  onFatal(motivo)                 'denied' | 'no-mic' | 'network' | 'unsupported'
   * Devuelve una función para cerrar.
   */
  open(cb) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let closed = false; let rec = null; let timer; let quickEnds = 0; let netErrors = 0;
    let finishClose;
    if (!Rec) { queueMicrotask(() => !closed && cb.onFatal?.('unsupported')); return () => { closed = true; }; }

    const fatal = (why) => { if (!closed) { closed = true; cb.onFatal?.(why); } };

    const start = () => {
      if (closed) return;
      const r = rec = new Rec();
      const born = performance.now();
      let interim = ''; let retryDelay = 60;
      r.lang = LANGS[this.lang]; r.continuous = true; r.interimResults = true; r.maxAlternatives = 5;
      r.onstart = () => { if (!closed) cb.onReady?.(); };
      r.onresult = (e) => {
        if (closed) return;
        quickEnds = 0; netErrors = 0; interim = '';
        for (let i = e.resultIndex; i < e.results.length && !closed; i++) {
          const res = e.results[i];
          if (res.isFinal) {
            const alts = Array.from(res, (a) => a.transcript.trim()).filter(Boolean);
            if (alts.length) cb.onFinal?.(alts, res[0].confidence);
          } else interim += res[0].transcript;
        }
        if (!closed && interim.trim()) cb.onInterim?.(interim.trim());
      };
      r.onerror = (e) => {
        if (closed) return;
        switch (e.error) {
          case 'no-speech': cb.onSilence?.(); break;
          case 'not-allowed': case 'service-not-allowed': fatal('denied'); break;
          case 'audio-capture': fatal('no-mic'); break;
          case 'language-not-supported':
            if (this.lang < LANGS.length - 1) this.lang++; else fatal('unsupported');
            break;
          case 'network': if (++netErrors >= 3) fatal('network'); else retryDelay = 500 * netErrors; break;
          default: retryDelay = 250; // 'aborted' por otra pestaña, etc.
        }
      };
      r.onend = () => {
        if (rec === r) rec = null;
        if (closed) { finishClose?.(); return; }
        if (interim.trim()) { const t = interim.trim(); interim = ''; cb.onFinal?.([t], 0.6); if (closed) return; }
        // Freno contra bucles de reinicio cuando la sesión muere apenas nace.
        if (performance.now() - born < 400) { if (++quickEnds >= 6) { fatal('network'); return; } retryDelay = Math.max(retryDelay, 200 * quickEnds); } else quickEnds = 0;
        timer = setTimeout(start, retryDelay);
      };
      try { r.start(); } catch { timer = setTimeout(start, 300); }
    };

    this.closing.then(start);

    const close = () => {
      if (this.active === close) this.active = null;
      closed = true; clearTimeout(timer);
      if (!rec) return;
      const r = rec;
      // La próxima apertura espera a que esta sesión haya soltado el micrófono.
      this.closing = new Promise((res) => { finishClose = res; setTimeout(res, 700); });
      try { r.abort(); } catch { finishClose(); }
    };
    this.active = close;
    return close;
  }

  /** Cierra lo que esté abierto y resuelve cuando el navegador soltó el micrófono. */
  silence() { this.active?.(); return this.closing; }
}

/** Pide permiso y devuelve el stream (para el medidor de la prueba de micrófono). */
export async function requestMic() {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('unsupported'), { reason: 'unsupported' });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    throw Object.assign(new Error(e.name), { reason: e.name === 'NotFoundError' || e.name === 'NotReadableError' ? 'no-mic' : 'denied' });
  }
}

export const MIC_ERRORS = {
  denied: 'El navegador no tiene permiso para usar el micrófono. Tocá el candado de la barra de direcciones, permití el micrófono y recargá la página.',
  'no-mic': 'No encuentro ningún micrófono disponible. Revisá que esté conectado y que otra aplicación no lo esté usando.',
  network: 'El servicio de reconocimiento de voz no responde. Revisá tu conexión a internet.',
  unsupported: 'Este navegador no reconoce la voz. Para jugar hablando, abrí el juego en Google Chrome.',
};
