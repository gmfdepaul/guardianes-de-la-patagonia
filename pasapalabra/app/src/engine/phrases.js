// Libreto del presentador. {n} = nombre, {r} = respuesta, {c} = cantidad.
export const SCRIPT = {
  welcome: [
    '¡Buenas noches y bienvenidos a El Rosco! Hoy juega {n}. ¡Fuerte ese aplauso!',
    '¡Hola, hola! Arranca El Rosco, y en el centro del estudio está {n}. ¡Qué lindo tenerte acá!',
    '¡Se encienden las luces! Bienvenido el público, y bienvenida la valentía de {n}, que viene por el rosco.',
  ],
  rules: [
    'Te cuento las reglas. Son veintisiete letras y tenés {t}. Yo leo la definición y, cuando termino, se abre el micrófono. Si no la sabés, decí pasapalabra y volvemos después. El reloj corre solamente cuando te toca a vos.',
  ],
  rulesKeyboard: [
    'Te cuento las reglas. Son veintisiete letras y tenés {t}. Yo leo la definición y vos escribís la respuesta. Si no la sabés, tocá pasapalabra y volvemos después. El reloj corre solamente cuando te toca a vos.',
  ],
  go: ['¿Todo listo? ¡Arranca el tiempo!', '¡Mucha suerte, {n}! ¡Empezamos!', 'Respirá hondo, {n}. ¡Vamos con la primera!'],
  correct: [
    '¡Muy bien! Respuesta correcta.', '¡Correcto!', '¡Excelente! Seguimos.', '¡Eso es!', '¡Eso mismo!', '¡Exacto!',
    '¡Impecable!', '¡Bien ahí, {n}!', '¡Correctísimo!', '¡Qué bien!', '¡Perfecto! Vamos con la siguiente.', '¡Así se juega!',
    '¡Sí! {r}.', '¡Adentro!', '¡Muy bien, {n}!',
  ],
  streak: ['¡{c} seguidas! ¡Qué racha, {n}!', '¡Correcto, y van {c} al hilo!', '¡{c} de corrido! ¡Qué nivel!'],
  wrong: [
    'No es correcto. La respuesta era {r}.', '¡Uy, no! Era {r}.', 'Lástima. La correcta era {r}.', 'No. Buscábamos {r}.',
    '¡Qué pena! Era {r}. Seguimos.', 'No es esa. La respuesta era {r}. ¡Arriba, {n}!', 'Casi, pero no. Era {r}.',
  ],
  pass: [
    'Dejamos esta letra pendiente y continuamos.', '¡Pasapalabra! Seguimos.', 'Después volvemos.', 'Queda en amarillo. Vamos.',
    'Bien jugado, la guardamos.', 'Sin problema, sigue la próxima.', 'La dejamos para la vuelta.',
  ],
  lap: ['¡Vuelta completa! Volvemos a las pendientes: te quedan {c}.', '¡Otra vuelta! Vamos por las {c} que faltan.'],
  lapOne: ['¡Te queda una sola letra, {n}! Vamos por ella.', '¡Una sola! Falta una sola letra.'],
  unclear: ['No te escuché bien. ¿Me la repetís?', 'Perdón, ¿cómo dijiste?', '¿Me lo decís de nuevo, más claro?'],
  extra: ['Decime una sola respuesta, por favor.', 'Necesito una única respuesta. ¿Cuál es?'],
  silence: ['Te escucho, {n}. Si no la sabés, decí pasapalabra.', '¿Seguís ahí? Podés decir pasapalabra.', '¿Te animás con esta? Te escucho.'],
  t30: ['¡Ojo, que te quedan treinta segundos!', '¡Atención al reloj! Treinta segundos.'],
  t10: ['¡Atención! Te quedan solamente diez segundos.', '¡Diez segundos, {n}!'],
  pause: ['Hacemos una pausa. Cuando quieras, decí continuar.'],
  pauseKeyboard: ['Hacemos una pausa. Tocá continuar cuando quieras.'],
  resume: ['¡Volvemos!', '¡Seguimos en el aire!', '¡Listo, continuamos!'],
  confirm: ['¿Seguro que querés terminar la partida? Decí sí o no.'],
  confirmKeyboard: ['¿Seguro que querés terminar la partida?'],
  micFail: ['Tenemos un problemita técnico con el micrófono. Podés escribir la respuesta con el teclado.'],
  timeup: ['¡Se terminó el tiempo!', '¡Tiempo! Hasta acá llegamos.'],
  perfect: ['¡Impresionante! ¡Completaste el rosco! Veintisiete de veintisiete. ¡{n}, esto es histórico!'],
  complete: ['¡Resolviste todas las letras, {n}! Fueron {c}. ¡Felicitaciones!'],
  great: ['¡Qué partida, {n}! {c}. ¡Felicitaciones, un aplauso enorme!'],
  good: ['¡Muy buen juego, {n}! {c}. ¡Felicitaciones!'],
  low: ['Terminaste con {c}, {n}. ¡Felicitaciones por animarte! La próxima lo rompemos.'],
  record: ['¡Y además es tu nuevo récord personal!'],
  bye: ['Gracias por jugar. ¡Nos vemos en el próximo rosco!'],
  test: ['¡Hola, {n}! Soy el presentador de El Rosco. Si me escuchás bien, estamos listos para salir al aire.'],
};

/** Reparte las frases como un mazo: no repite hasta agotar la lista. */
export function createHost(rnd = Math.random) {
  const decks = {}; const last = {};
  return (key, vars = {}) => {
    if (!decks[key]?.length) {
      const d = SCRIPT[key].slice();
      for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
      if (d.length > 1 && d[d.length - 1] === last[key]) d.unshift(d.pop());
      decks[key] = d;
    }
    const line = last[key] = decks[key].pop();
    const text = line.replace(/\{(\w)\}/g, (_, k) => vars[k] ?? '')
      .replace(/,\s*([!?.])/g, '$1').replace(/¡\s*,\s*/g, '¡').replace(/\s+([!?.,:])/g, '$1');
    return text.replace(/(^[¡¿]?|[.!?]\s+[¡¿]?)([a-záéíóúñ])/g, (_, a, b) => a + b.toUpperCase());
  };
}

export const LETTER_NAMES = {
  A: 'a', B: 'be larga', C: 'ce', D: 'de', E: 'e', F: 'efe', G: 'ge', H: 'hache', I: 'i', J: 'jota', K: 'ka', L: 'ele', M: 'eme',
  N: 'ene', Ñ: 'eñe', O: 'o', P: 'pe', Q: 'cu', R: 'erre', S: 'ese', T: 'te', U: 'u', V: 've corta', W: 'doble ve', X: 'equis', Y: 'i griega', Z: 'zeta',
};

export const questionSpeech = (q) => `${q.starts ? 'Empieza con la' : 'Contiene la'} ${LETTER_NAMES[q.letter]}. ${q.clue}.`;

export function spokenTime(s) {
  const m = Math.floor(s / 60); const r = s % 60;
  const mm = m === 1 ? 'un minuto' : `${m} minutos`;
  return !m ? `${r} segundos` : !r ? mm : `${mm} y ${r} segundos`;
}

export const spokenScore = (n) => (n === 1 ? 'una respuesta correcta' : `${n || 'cero'} respuestas correctas`);
