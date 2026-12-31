import { memo } from 'react';

const N = 27;
const STATUS = { idle: 'sin responder', passed: 'pendiente', correct: 'acertada', wrong: 'incorrecta' };

export const Rosco = memo(function Rosco({ letters, index = -1, spin = false, children }) {
  return (
    <div className={`rosco ${spin ? 'spin' : ''}`}>
      <svg viewBox="0 0 1000 1000" role="img" aria-label="Rosco de letras">
        <defs>
          {[['idle', '#4d86ff', '#1a45d6', '#0b2189'], ['passed', '#ffe66b', '#ffc21a', '#c98200'], ['correct', '#6df0a0', '#17b863', '#04713a'], ['wrong', '#ff8b8b', '#ea2f43', '#8e0c22']].map(([k, a, b, c]) => (
            <radialGradient key={k} id={`g-${k}`} cx="38%" cy="28%" r="80%">
              <stop offset="0" stopColor={a} /><stop offset=".5" stopColor={b} /><stop offset="1" stopColor={c} />
            </radialGradient>
          ))}
          <linearGradient id="g-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#9db8ff" /><stop offset="1" stopColor="#3f5fc9" /></linearGradient>
          <linearGradient id="g-track" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3d6bff" stopOpacity=".55" /><stop offset="1" stopColor="#0d1e6e" stopOpacity=".25" /></linearGradient>
        </defs>
        <circle cx="500" cy="500" r="430" fill="none" stroke="url(#g-track)" strokeWidth="76" />
        <circle cx="500" cy="500" r="382" fill="none" stroke="#7fa4ff" strokeOpacity=".35" strokeWidth="2" />
        <circle cx="500" cy="500" r="478" fill="none" stroke="#7fa4ff" strokeOpacity=".35" strokeWidth="2" />
        <g className="orbit">
          {letters.map((l, i) => {
            const a = (i / N) * 2 * Math.PI - Math.PI / 2;
            const on = i === index;
            return (
              <g key={l.letter} transform={`translate(${(500 + 430 * Math.cos(a)).toFixed(1)} ${(500 + 430 * Math.sin(a)).toFixed(1)})`}>
                <g className={`ball ${l.status} ${on ? 'on' : ''}`} style={{ '--i': i }}>
                  <title>{`${l.letter}: ${STATUS[l.status]}`}</title>
                  {on && <circle className="halo" r="62" />}
                  <circle r="45" fill="url(#g-rim)" />
                  <circle key={l.status} className="face" r="40" fill={`url(#g-${l.status})`} />
                  <ellipse cx="-6" cy="-21" rx="23" ry="11" fill="#fff" opacity=".28" />
                  <text y="17" textAnchor="middle">{l.letter}</text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="rosco-core">{children}</div>
    </div>
  );
});
