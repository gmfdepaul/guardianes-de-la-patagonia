import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Music, Volume2, Mic2 } from 'lucide-react';
import { parseCommand } from '../engine/match.js';

export function Slider({ id, label, icon: Icon, value, onChange, min = 0, max = 1, step = 0.05, format = (v) => `${Math.round(v * 100)} %` }) {
  return (
    <label className="slider" htmlFor={id}>
      <span>{Icon && <Icon size={18} aria-hidden="true" />}{label}</span>
      <input id={id} type="range" min={min} max={max} step={step} value={value} style={{ '--p': `${((value - min) / (max - min)) * 100}%` }} onChange={(e) => onChange(+e.target.value)} />
      <output htmlFor={id}>{format(value)}</output>
    </label>
  );
}

export function Volumes({ config, update, voiceFixed }) {
  return (
    <div className="volumes">
      <Slider id="vol-music" label="Música" icon={Music} value={config.music} onChange={(music) => update({ music })} />
      <Slider id="vol-sfx" label="Efectos" icon={Volume2} value={config.sfx} onChange={(sfx) => update({ sfx })} />
      {!voiceFixed && <Slider id="vol-voice" label="Presentador" icon={Mic2} value={config.voice} onChange={(voice) => update({ voice })} />}
    </div>
  );
}

export function Switch({ id, checked, onChange, children, disabled }) {
  return (
    <label className="switch" htmlFor={id}>
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" /><span>{children}</span>
    </label>
  );
}

export function FullscreenButton() {
  const [on, setOn] = useState(Boolean(document.fullscreenElement));
  useEffect(() => { const f = () => setOn(Boolean(document.fullscreenElement)); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {});
  return <button type="button" className="icon-btn" onClick={toggle} aria-label={on ? 'Salir de pantalla completa' : 'Pantalla completa'} title={on ? 'Salir de pantalla completa' : 'Pantalla completa'}>{on ? <Minimize size={20} /> : <Maximize size={20} />}</button>;
}

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} className="dialog" onCancel={(e) => { e.preventDefault(); onClose?.(); }} aria-label={title}><h2>{title}</h2>{children}</dialog>;
}

/** Escucha comandos fuera de la partida («empezar» en los menús). */
export function useVoiceCommand(active, { listener, audio, allowed, onCommand, onFatal }) {
  const cb = useRef(); cb.current = { onCommand, onFatal };
  const key = allowed.join();
  useEffect(() => {
    if (!active) return undefined;
    audio.setDuck('standby');
    const list = key.split(',');
    let fired = false;
    const hear = (alts) => { for (const t of alts) { const c = parseCommand(t, list); if (c && !fired) { fired = true; cb.current.onCommand(c); return; } } };
    const close = listener.open({ onInterim: (t) => hear([t]), onFinal: hear, onFatal: (w) => cb.current.onFatal?.(w) });
    return () => { close(); audio.setDuck('full'); };
  }, [active, key, listener, audio]);
}
