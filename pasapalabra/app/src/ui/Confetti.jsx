import { useEffect, useRef } from 'react';

const COLORS = ['#ffc21a', '#17b863', '#ea2f43', '#4d86ff', '#fff', '#7fe0ff'];

export function Confetti({ seconds = 9 }) {
  const ref = useRef(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const c = ref.current; const g = c.getContext('2d');
    const size = () => { c.width = innerWidth; c.height = innerHeight; }; size();
    addEventListener('resize', size);
    const bits = Array.from({ length: 220 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height, s: 5 + Math.random() * 8, v: 2 + Math.random() * 3, w: Math.random() * 6, r: Math.random() * 6, c: COLORS[i % COLORS.length] }));
    const t0 = performance.now(); let raf;
    const draw = (t) => {
      const el = (t - t0) / 1000; g.clearRect(0, 0, c.width, c.height);
      for (const b of bits) {
        b.y += b.v; b.r += 0.09; b.x += Math.sin(b.r + b.w) * 1.3;
        if (b.y > c.height + 20 && el < seconds - 3) { b.y = -20; b.x = Math.random() * c.width; }
        g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 1.7)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s / 1.5); g.restore();
      }
      if (el < seconds) raf = requestAnimationFrame(draw); else g.clearRect(0, 0, c.width, c.height);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); };
  }, [seconds]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}
