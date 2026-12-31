import { describe, it, expect } from 'vitest';
import { BANK, LETTERS, CATEGORIES, buildRosco, coverage } from '../src/data/questions.js';
import { normalize, judge, knownAnswers } from '../src/engine/match.js';

const has = (s) => normalize(s).toUpperCase();

describe('banco de preguntas', () => {
  it('tiene al menos 270 preguntas y 10 por letra', () => {
    expect(BANK.length).toBeGreaterThanOrEqual(270);
    for (const l of LETTERS) expect(BANK.filter((q) => q.letter === l).length, l).toBeGreaterThanOrEqual(10);
  });
  it('cada letra tiene al menos 3 preguntas por nivel', () => {
    for (const l of LETTERS) for (const n of [1, 2, 3])
      expect(BANK.filter((q) => q.letter === l && q.level === n).length, l + n).toBeGreaterThanOrEqual(3);
  });
  it('cada categoría tiene material suficiente', () => {
    for (const c of Object.keys(CATEGORIES)) expect(BANK.filter((q) => q.cat === c).length, c).toBeGreaterThanOrEqual(20);
  });
  it.each(BANK.map((q) => [q.id, q]))('%s: letra, formato y definición', (_, q) => {
    expect(CATEGORIES[q.cat]).toBeTruthy();
    expect([1, 2, 3]).toContain(q.level);
    if (q.starts) expect(has(q.answer)[0]).toBe(q.letter);
    else { expect(has(q.answer)).toContain(q.letter); expect(has(q.answer)[0]).not.toBe(q.letter); }
    expect(q.clue.length).toBeGreaterThan(10);
    expect(q.clue.length).toBeLessThan(125);
    const words = normalize(q.clue).split(' ');
    const stem = normalize(q.answer).split(' ').filter((w) => w.length > 3);
    for (const w of stem) expect(words, `la definición revela «${w}»`).not.toContain(w);
    expect(judge(q.answer, q, knownAnswers(BANK, q))).toBe('correct');
    for (const a of q.aliases) expect(judge(a, q, knownAnswers(BANK, q)), a).toBe('correct');
  });
  it('no repite respuestas', () => {
    const ids = BANK.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('ninguna respuesta se acepta para otra pregunta de la misma letra', () => {
    for (const q of BANK) for (const o of BANK) if (o !== q && o.letter === q.letter)
      expect(judge(o.answer, q, knownAnswers(BANK, q)), `${o.answer} → ${q.answer}`).not.toBe('correct');
  });
});

describe('armado del rosco', () => {
  it('da 27 letras en orden y respeta nivel y categoría cuando puede', () => {
    const r = buildRosco({ level: 2 });
    expect(r.map((q) => q.letter)).toEqual(LETTERS);
    expect(r.every((q) => q.level === 2)).toBe(true);
    const g = buildRosco({ level: 1, cats: ['GEO'] });
    expect(g).toHaveLength(27);
    expect(g.filter((q) => q.cat === 'GEO').length).toBeGreaterThan(20);
  });
  it('evita las preguntas recientes', () => {
    const a = buildRosco({ level: 1 });
    const b = buildRosco({ level: 1, seen: a.map((q) => q.id) });
    expect(b.some((q, i) => q.id === a[i].id)).toBe(false);
  });
  it('informa la cobertura', () => {
    expect(coverage({ level: 0, cats: Object.keys(CATEGORIES) })).toBe(27);
  });
});
