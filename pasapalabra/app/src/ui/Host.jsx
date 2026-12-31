import { useEffect, useRef } from 'react';

/** Presentador ilustrado. `mood`: 'talk' | 'listen' | 'happy' | 'sad' | 'idle'. */
export function Host({ gender = 'm', mood = 'idle', speaking = false, level }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!speaking) { el.style.setProperty('--m', 0); return undefined; }
    let raf; let v = 0; let target = 0.6; let next = 0;
    const loop = (t) => {
      // Con audio propio se usa la amplitud real; SpeechSynthesis no la expone, así que se imita el ritmo silábico.
      const real = level?.();
      if (real != null) target = real;
      else if (t > next) { target = Math.random() < 0.16 ? 0.05 : 0.25 + Math.random() * 0.75; next = t + 70 + Math.random() * 80; }
      v += (target - v) * 0.35;
      el.style.setProperty('--m', v.toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [speaking, level]);

  const f = gender === 'f';
  const hair = f ? '#4a2513' : '#22160f';
  return (
    <svg ref={ref} className={`host ${mood}`} viewBox="0 0 300 320" role="img" aria-label="Presentador virtual">
      <defs>
        <linearGradient id="skin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd9b8" /><stop offset="1" stopColor="#e2a27a" /></linearGradient>
        <linearGradient id="suit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={f ? '#e3264d' : '#2a3f9e'} /><stop offset="1" stopColor={f ? '#7d0b2a' : '#0a1550'} /></linearGradient>
        <clipPath id="mouthclip"><ellipse className="mouth-hole" cx="150" cy="168" rx="19" ry="13" /></clipPath>
      </defs>
      <g className="host-body">
        {f && <path className="sway" d="M88 118c-10 60-14 110 0 142 20 10 104 10 124 0 14-32 10-82 0-142z" fill={hair} />}
        <path d="M22 320c2-58 34-84 90-98l38 20 38-20c56 14 88 40 90 98z" fill="url(#suit)" />
        {f ? <path d="M112 222l38 62 38-62-12-10h-52z" fill="url(#skin)" />
          : <><path d="M112 222l38 74 38-74-14-12h-48z" fill="#f6f8ff" /><path d="M150 246l-13-14 13-10 13 10zM141 248h18l9 72h-36z" fill="#ffc21a" /></>}
        <path d="M112 220l38 118-22-18H96l-18-62 14-6-10-16zM188 220l-38 118 22-18h32l18-62-14-6 10-16z" fill={f ? '#a5143a' : '#16267a'} />
        <circle cx="222" cy="276" r="7" fill="#ffc21a" /><circle cx="222" cy="276" r="3.4" fill="#fff6d6" />
        <path d="M128 180h44v36c0 14-44 14-44 0z" fill="#cf8c66" />
      </g>
      <g className="host-head">
        <ellipse cx="91" cy="136" rx="11" ry="17" fill="#e2a27a" /><ellipse cx="209" cy="136" rx="11" ry="17" fill="#e2a27a" />
        <path d="M92 118c0-52 24-74 58-74s58 22 58 74c0 48-24 88-58 88s-58-40-58-88z" fill="url(#skin)" />
        {f ? (
          <path d="M84 146c-12-74 18-116 68-116s78 42 64 116c-6-30-14-48-34-62-28 16-58 20-80 18-10 12-14 26-18 44z" fill={hair} />
        ) : (
          <path d="M88 126c-10-56 14-94 66-94 46 0 70 32 58 94-4-16-8-28-16-38-28 6-62 0-80-14-14 12-24 30-28 52z" fill={hair} />
        )}
        <g className="brows" fill="none" stroke={hair} strokeWidth={f ? 4 : 6} strokeLinecap="round">
          <path className="brow l" d="M112 111q13-8 27-2" /><path className="brow r" d="M161 109q14-6 27 2" />
        </g>
        <g className="eyes">
          {[126, 174].map((x) => (
            <g key={x}><ellipse cx={x} cy="128" rx="11.5" ry="9.5" fill="#fff" /><g className="iris"><circle cx={x} cy="128" r="6.4" fill="#4b2c17" /><circle cx={x} cy="128" r="3" fill="#120a05" /><circle cx={x + 2.4} cy="125.4" r="2" fill="#fff" /></g>
              {f && <path d={`M${x - 13} 124q13-12 26 0`} fill="none" stroke="#2a130a" strokeWidth="3.4" strokeLinecap="round" />}</g>
          ))}
        </g>
        <path d="M150 130c-2 10-8 17-6 20 3 4 9 4 12 1" fill="none" stroke="#c67d58" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="112" cy="156" r="11" fill="#ff8d7a" opacity=".28" /><circle cx="188" cy="156" r="11" fill="#ff8d7a" opacity=".28" />
        <path className="lips smile" d="M130 166q20 17 40 0" fill="none" stroke={f ? '#c81e44' : '#a34a3a'} strokeWidth="5" strokeLinecap="round" />
        <path className="lips frown" d="M134 174q16-11 32 0" fill="none" stroke={f ? '#c81e44' : '#a34a3a'} strokeWidth="5" strokeLinecap="round" />
        <g className="mouth">
          <ellipse className="mouth-hole" cx="150" cy="168" rx="21" ry="15" fill={f ? '#c81e44' : '#a34a3a'} />
          <g clipPath="url(#mouthclip)"><rect x="125" y="150" width="50" height="36" fill="#5a1020" /><rect x="132" y="152" width="36" height="9" rx="3" fill="#fff" /><ellipse cx="150" cy="181" rx="13" ry="7" fill="#ef6a72" /></g>
        </g>
        {f && <><circle cx="90" cy="158" r="5" fill="#ffc21a" /><circle cx="210" cy="158" r="5" fill="#ffc21a" /></>}
        <g><path d="M206 140c6 34-10 44-30 46" fill="none" stroke="#1a2247" strokeWidth="4" strokeLinecap="round" /><rect x="164" y="180" width="17" height="10" rx="5" fill="#1a2247" /><rect x="203" y="124" width="11" height="26" rx="5.5" fill="#1a2247" /></g>
      </g>
    </svg>
  );
}
