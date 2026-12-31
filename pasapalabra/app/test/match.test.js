import { describe, it, expect } from 'vitest';
import { BANK } from '../src/data/questions.js';
import { judge, judgeAll, parseCommand, knownAnswers } from '../src/engine/match.js';

const Q = (answer, aliases = []) => ({ answer, aliases });
const bankQ = (a) => BANK.find((q) => q.answer === a);
const j = (t, a) => judge(t, bankQ(a), knownAnswers(BANK, bankQ(a)));

describe('respuestas aceptadas', () => {
  it.each([
    ['JAPÓN', 'Japón'], ['japon.', 'Japón'], ['¿Es Japón?', 'Japón'], ['creo que es el Danubio', 'Danubio'],
    ['el río Danubio', 'Danubio'], ['baca', 'Vaca'], ['sorro', 'Zorro'], ['shegua', 'Yegua'],
    ['la jirafa', 'Jirafa'], ['girafa', 'Jirafa'], ['dulce de leche', 'Dulce de leche'], ['8', 'Ocho'], ['15', 'Quince'],
    ['wi-fi', 'Wifi'], ['Gabriel García Márquez', 'García Márquez'], ['eh… San Martín', 'San Martín'],
    ['tortuga tortuga', 'Tortuga'], ['La Pampa', 'La Pampa'],
  ])('«%s» vale para %s', (t, a) => expect(j(t, a)).toBe('correct'));
  it('tolera un sonido débil mal transcripto en palabras largas', () => {
    expect(j('termómetros', 'Termómetro')).toBe('correct');
    expect(j('universidá', 'Universidad')).toBe('correct');
    expect(j('esgrina', 'Esgrima')).toBe('correct');
  });
});

describe('respuestas rechazadas', () => {
  it.each([
    ['cabello', Q('Caballo')], ['paloma', Q('Palomo')], ['Austria', Q('Australia')], ['Irlanda', Q('Islandia')],
    ['mesa', Q('Pesa')], ['pato', Q('Gato')],
  ])('«%s» no vale', (t, q) => expect(judge(t, q)).not.toBe('correct'));
  it('no acepta otra respuesta del banco por parecido', () => {
    expect(j('Urano', 'Uranio')).not.toBe('correct');
    expect(j('Venezuela', 'Venecia')).toBe('wrong');
  });
  it('pide repetir si la respuesta viene entre otras palabras', () => expect(j('perro gato caballo', 'Gato')).toBe('extra'));
  it('ignora las muletillas', () => { expect(j('eh… a ver', 'Gato')).toBe('empty'); expect(j('', 'Gato')).toBe('empty'); });
  it('las alternativas secundarias solo cuentan si son exactas', () => {
    expect(judgeAll(['ganado', 'gato'], bankQ('Gato'))).toBe('correct');
    expect(judgeAll(['heladera', 'helada'], bankQ('Helado'))).not.toBe('correct');
  });
});

describe('comandos', () => {
  it.each([
    ['Pasapalabra', 'pass'], ['paso palabra', 'pass'], ['pasa palabra', 'pass'], ['no sé, pasapalabra', 'pass'], ['Paso.', 'pass'],
    ['Repetir', 'repeat'], ['repetí la pregunta por favor', 'repeat'], ['¿Podés repetir?', 'repeat'],
    ['Pausa', 'pause'], ['Continuar', 'resume'], ['continuá', 'resume'], ['Empezar', 'start'], ['empezá', 'start'],
    ['terminar partida', 'end'], ['terminar la partida', 'end'], ['sí', 'yes'], ['no', 'no'],
    ['San Martín', null], ['palabra', null], ['noche', null],
  ])('«%s» → %s', (t, c) => expect(parseCommand(t)).toBe(c));
  it('ningún comando pisa una respuesta', () => {
    for (const q of BANK) expect(parseCommand(q.answer), q.answer).toBe(null);
  });
});
