import raw from './bank.txt?raw';

export const LETTERS = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'];

export const CATEGORIES = {
  CUL: 'Cultura general', GEO: 'Geografía', HIS: 'Historia', DEP: 'Deportes',
  CIE: 'Ciencia', CTV: 'Cine y televisión', MUS: 'Música', LIT: 'Literatura',
  NAT: 'Naturaleza', GAS: 'Gastronomía', ARG: 'Argentina', TEC: 'Tecnología',
};

export const LEVELS = { 1: 'Fácil', 2: 'Intermedio', 3: 'Difícil' };

export function parseBank(text) {
  const out = [];
  let letter = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line[0] === '#') continue;
    if (line[0] === '@') { letter = line.slice(1).trim(); continue; }
    const [level, cat, mode, answer, aliases, clue] = line.split('|');
    out.push({
      id: `${letter}-${answer}`, letter, level: +level, cat, answer, clue,
      starts: mode === 'E',
      aliases: aliases ? aliases.split(';') : [],
    });
  }
  return out;
}

export const BANK = parseBank(raw);

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

/** Cuántas letras cubre la selección sin recurrir a preguntas de reserva. */
export function coverage({ level, cats }) {
  return LETTERS.filter((l) => BANK.some((q) => q.letter === l
    && (!level || q.level === level) && cats.includes(q.cat))).length;
}

/**
 * Elige una pregunta por letra. Si con los filtros no hay ninguna, relaja primero
 * la dificultad (al nivel más cercano) y recién después la categoría.
 * `seen` son los ids usados hace poco: se evitan mientras haya alternativa.
 */
export function buildRosco({ level = 0, cats = Object.keys(CATEGORIES), seen = [] }, rnd = Math.random) {
  const recent = new Set(seen);
  return LETTERS.map((letter) => {
    const all = BANK.filter((q) => q.letter === letter);
    const inCat = all.filter((q) => cats.includes(q.cat));
    let pool = inCat.filter((q) => !level || q.level === level);
    if (!pool.length && inCat.length) {
      const d = Math.min(...inCat.map((q) => Math.abs(q.level - level)));
      pool = inCat.filter((q) => Math.abs(q.level - level) === d);
    }
    if (!pool.length) pool = all.filter((q) => !level || q.level === level);
    if (!pool.length) pool = all;
    const fresh = pool.filter((q) => !recent.has(q.id));
    return pick(fresh.length ? fresh : pool, rnd);
  });
}
