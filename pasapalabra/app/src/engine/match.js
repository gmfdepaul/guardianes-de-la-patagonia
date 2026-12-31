// Validación de respuestas y comandos a partir de lo que transcribe el micrófono
// (o de lo que se escribe con el teclado).

export function normalize(s) {
  return (s || '').toLowerCase()
    .replace(/ñ/g, '\u0001').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0001/g, 'ñ')
    .replace(/[^a-z0-9ñ]+/g, ' ').trim();
}

const DIGITS = { 8: 'ocho', 15: 'quince' };

/** Reduce una palabra a cómo suena en el español rioplatense. */
export function phonetic(s) {
  return normalize(s).split(' ').map((w) => DIGITS[w] || w).join(' ')
    .replace(/sh/g, 'y').replace(/ch/g, 'C').replace(/ll/g, 'y')   // sheísmo y yeísmo
    .replace(/ph/g, 'f').replace(/th/g, 't').replace(/h/g, '')
    .replace(/\bps/g, 's')
    .replace(/qu(?=[ei])/g, 'k').replace(/q/g, 'k').replace(/ck/g, 'k')
    .replace(/g(?=[ei])/g, 'j').replace(/gu(?=[ei])/g, 'g')
    .replace(/x/g, 'ks').replace(/c(?=[ei])/g, 's').replace(/z/g, 's').replace(/c/g, 'k')
    .replace(/v/g, 'b').replace(/\bw/g, 'gu').replace(/w/g, 'u')
    .replace(/y\b/g, 'i').replace(/ñ/g, 'ni').replace(/m(?=[fbp])/g, 'n')
    .replace(/([a-zC])\1+/g, '$1');
}

const compact = (s) => phonetic(s).replace(/ /g, '');

// Palabras de relleno que se dicen antes o después de la respuesta.
const FILLER = new Set(('el la los las lo un una unos unas es son era fue seria sera de del al a ' +
  'eh em mm mmm este ah oh ay uy bueno a ver si no yo creo que me parece pienso digo dije respuesta correcta ' +
  'mi se llama puede ser debe tiene quizas tal vez por favor con y o esta estan').split(' '));
// Sustantivos genéricos que pueden acompañar un nombre propio («río Danubio»).
const GENERIC = new Set(('rio cerro monte lago isla islas ciudad provincia pais mar planeta palabra letra ' +
  'don senor señor doctor reina rey emperador general capitan animal fruta instrumento pelicula').split(' '));

const strip = (tokens, sets) => tokens.filter((t) => !sets.some((s) => s.has(t)));

export function levenshtein(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// Consonantes y vocales que un reconocedor confunde con facilidad.
const CONFUSABLE = ['mn', 'bp', 'dt', 'kg', 'lr', 'sf', 'jg', 'ei', 'ou', 'yi', 'bf', 'dr', 'yj'];
const isConfusable = (x, y) => CONFUSABLE.some((p) => p.includes(x) && p.includes(y));

/** Verdadero solo si `a` y `b` difieren en UN sonido débil (nunca en género ni en palabras cortas). */
export function weakDifference(a, b) {
  if (Math.min(a.length, b.length) < 6 || a[0] !== b[0]) return false;
  if (a === b) return true;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j);
  const y = b.slice(i, b.length - j);
  if (x.length === 1 && y.length === 1) return isConfusable(x, y) && j > 0;
  // Sonido de más o de menos: «s» aspirada, «d» final, consonante implosiva.
  if (x.length + y.length === 1) return 'sdnrgkbpt'.includes(x + y);
  return false;
}

/**
 * Compara una transcripción con la pregunta.
 * → 'correct' | 'near' (parecida: conviene pedir que la repita) | 'extra' (la dijo entre otras palabras)
 *   | 'empty' (solo muletillas) | 'wrong'
 * `known` es un Set con otras respuestas del banco (en forma fonética): una palabra
 * que es respuesta de otra pregunta nunca se acepta por aproximación.
 */
export function judge(text, q, known = new Set()) {
  const norm = normalize(text);
  if (!norm) return 'empty';
  const targets = [q.answer, ...q.aliases].map(compact);
  const tokens = norm.split(' ');
  const forms = [tokens, strip(tokens, [FILLER]), strip(tokens, [FILLER, GENERIC])].filter((f) => f.length);
  if (forms.some((f) => targets.includes(compact(f.join(' '))))) return 'correct';
  // «dulce de leche» y similares: comparar también sin muletillas del lado de la respuesta.
  const bare = [q.answer, ...q.aliases]
    .map((t) => compact(strip(normalize(t).split(' '), [FILLER]).join(' '))).filter(Boolean);
  if (forms.some((f) => bare.includes(compact(f.join(' '))))) return 'correct';
  if (forms.length === 1) return 'empty'; // no quedó nada además de muletillas

  const main = compact(forms[1].join(' '));
  if (!main) return 'empty';
  // Tartamudeo o repetición: «Perú, Perú».
  const uniq = [...new Set(forms[1])];
  if (uniq.length < forms[1].length && targets.includes(compact(uniq.join(' ')))) return 'correct';

  if (!known.has(main) && targets.some((t) => weakDifference(main, t))) return 'correct';

  if (forms[1].length > 1) {
    for (let n = 1; n <= 4; n++) {
      for (let i = 0; i + n <= tokens.length; i++) {
        if (targets.includes(compact(tokens.slice(i, i + n).join(' ')))) return 'extra';
      }
    }
  }
  if (!known.has(main) && targets.some((t) => t.length >= 5
    && levenshtein(main, t) <= (t.length >= 9 ? 3 : 2) && main.length >= 4)) return 'near';
  return 'wrong';
}

/** Evalúa todas las alternativas que devuelve el reconocedor y se queda con la mejor. */
export function judgeAll(alternatives, q, known) {
  const rank = ['correct', 'extra', 'near', 'wrong', 'empty'];
  const verdicts = alternatives.map((t) => judge(t, q, known));
  // Las alternativas secundarias solo cuentan si coinciden exactamente.
  if (verdicts.includes('correct')) return 'correct';
  return rank.find((r) => r === verdicts[0]) || 'empty';
}

const COMMANDS = [
  ['pass', /\bpasa? ?(la )?palabra\b|\bpaso (la )?palabra\b|^(paso|pasar|siguiente|la siguiente)$/],
  ['end', /^(terminar?|terminemos|finalizar?|terminar la|quiero terminar( la)?) ?(la )?(partida|juego|el juego)$|^terminar$/],
  ['repeat', /^(repetir|repeti|repite|repita|repetime|repetila|repetila de nuevo|repetir (la )?pregunta|repeti (la )?pregunta|repetime (la )?pregunta|otra vez|de nuevo|me repetis|podes repetir|podes repetir (la )?pregunta)$/],
  ['resume', /^(continuar?|continuemos|seguir|sigamos|segui|reanudar|reanuda)$/],
  ['pause', /^(pausa|pausar|pausa la partida|pausar (la )?partida|poner pausa|pone pausa)$/],
  ['start', /^(empezar|empeza|empieza|empecemos|comenzar|comencemos|arrancar|arranca|arranquemos|empezar (la )?partida|empezar (el )?juego)$/],
  ['yes', /^(si|si si|si quiero|seguro|confirmo|confirmar|dale|obvio|si terminar|si seguro|claro)$/],
  ['no', /^(no|no no|no quiero|cancelar|mejor no|seguir jugando|no seguir)$/],
];

/** Devuelve el comando pronunciado, o null. */
export function parseCommand(text, allowed) {
  const t = normalize(text).replace(/ (por favor|porfa)$/, '').replace(/^(eh|em|bueno|che) /, '');
  if (!t) return null;
  for (const [name, re] of COMMANDS) if ((!allowed || allowed.includes(name)) && re.test(t)) return name;
  return null;
}

export const knownAnswers = (bank, except) => new Set(
  bank.filter((q) => q !== except).flatMap((q) => [compact(q.answer)]));
