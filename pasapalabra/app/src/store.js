import { CATEGORIES } from './data/questions.js';

// Persistencia local tolerante: si el navegador bloquea localStorage el juego funciona igual.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(`rosco:${k}`)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(`rosco:${k}`, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

export const DEFAULTS = {
  name: '', level: 1, seconds: 150, cats: Object.keys(CATEGORIES), rules: true, mic: true, headphones: false,
  engine: 'browser', voiceURI: '', elevenVoice: '', elevenGender: 'm', rate: 1.05, music: 0.55, sfx: 0.7, voice: 1,
};

export const loadConfig = () => {
  const c = { ...DEFAULTS, ...read('config', {}) };
  c.cats = c.cats.filter((k) => CATEGORIES[k]);
  if (!c.cats.length) c.cats = DEFAULTS.cats;
  return c;
};
export const saveConfig = (c) => write('config', c);
export const loadHistory = () => read('history', []);
export const saveHistory = (h) => write('history', h.slice(0, 100));
export const loadSeen = () => read('seen', []);
export const saveSeen = (s) => write('seen', s.slice(0, 54));

// La clave de ElevenLabs vive solo en esta pestaña, nunca en el almacenamiento permanente.
export const loadKey = () => { try { return sessionStorage.getItem('rosco:eleven') || ''; } catch { return ''; } };
export const saveKey = (k) => { try { sessionStorage.setItem('rosco:eleven', k); } catch { /* idem */ } };
