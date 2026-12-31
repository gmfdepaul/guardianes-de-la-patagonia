import { useEffect, useRef, useState } from 'react';
import { Headphones, Mic, MicOff, Play as PlayIcon, Trophy, Trash2, Volume2, Check, KeyRound } from 'lucide-react';
import { CATEGORIES, LEVELS, coverage, BANK } from '../data/questions.js';
import { Listener, MIC_ERRORS, requestMic } from '../audio/Listener.js';
import { Speaker } from '../audio/Speaker.js';
import { createHost } from '../engine/phrases.js';
import { parseCommand } from '../engine/match.js';
import { Rosco } from './Rosco.jsx';
import { Host } from './Host.jsx';
import { Backdrop, EMPTY } from './App.jsx';
import { Dialog, FullscreenButton, Slider, Switch, Volumes, useVoiceCommand } from './bits.jsx';

const LEVEL_OPTIONS = [[1, 'Fácil'], [2, 'Intermedio'], [3, 'Difícil'], [0, 'Mezclado']];
const ALL = Object.keys(CATEGORIES);
const host = createHost();

export function Home(p) {
  const { config, update, mic, askMic, setMic, speaker, audio, listener, start, best, history } = p;
  const [dialog, setDialog] = useState(null);
  const [said, setSaid] = useState('');
  const voiceOn = config.mic && mic.status === 'granted' && !dialog && !speaker.speaking;
  useVoiceCommand(voiceOn, { listener, audio, allowed: ['start'], onCommand: start, onFatal: (error) => setMic({ status: 'error', error }) });

  const test = useRef(null);
  const testVoice = async () => {
    test.current?.abort(); const ctl = test.current = new AbortController();
    await audio.unlock(); audio.setDuck('speaking');
    const line = host('test', { n: config.name.trim() || 'participante' }); setSaid(line);
    audio.sfx('correct');
    try { await speaker.speak(line, { signal: ctl.signal }); } catch { /* cortada */ }
    if (test.current === ctl) { audio.setDuck('full'); setSaid(''); }
  };
  useEffect(() => () => test.current?.abort(), []);

  const cov = coverage(config);
  const toggleCat = (k) => {
    const all = config.cats.length === ALL.length;
    const cats = all ? [k] : config.cats.includes(k) ? config.cats.filter((c) => c !== k) : [...config.cats, k];
    update({ cats: cats.length ? cats : ALL });
  };

  return (
    <main className="stage home">
      <Backdrop />
      <section className="lobby">
        <Rosco letters={EMPTY} spin><Host gender={speaker.gender} mood={speaker.speaking ? 'talk' : 'happy'} speaking={speaker.speaking} /></Rosco>
        <h1>El Rosco</h1>
        <button type="button" className="btn primary huge" onClick={start} disabled={mic.status === 'asking'}><PlayIcon size={26} aria-hidden="true" />Empezar</button>
        <p className="lobby-hint" aria-live="polite">{said || (voiceOn ? 'También podés decir «empezar».' : mic.status === 'asking' ? 'Permití el micrófono en el aviso del navegador.' : 'Vas a contestar con el teclado.')}</p>
        {best && <p className="best"><Trophy size={18} aria-hidden="true" />Récord: {best.correct} de 27 en {best.used} s</p>}
      </section>

      <section className="setup" aria-label="Configuración">
        <div className="setup-bar">
          <h2>Prepará tu partida</h2>
          <button type="button" className="btn ghost" onClick={() => setDialog('history')}><Trophy size={18} aria-hidden="true" />Historial</button>
          <FullscreenButton />
        </div>

        <div className="pair">
          <label className="field" htmlFor="name"><span>Nombre del participante</span>
            <input id="name" type="text" maxLength={24} value={config.name} placeholder="¿Cómo te llamás?" autoComplete="off" onChange={(e) => update({ name: e.target.value })} /></label>
          <div className="field"><Slider id="seconds" label="Duración" min={60} max={300} step={10} value={config.seconds} format={(v) => `${v} s`} onChange={(seconds) => update({ seconds })} /></div>
        </div>

        <fieldset><legend>Dificultad</legend>
          <div className="segments">{LEVEL_OPTIONS.map(([v, t]) => (
            <label key={v}><input type="radio" name="level" id={`level-${v}`} checked={config.level === v} onChange={() => update({ level: v })} /><span>{t}</span></label>))}</div>
        </fieldset>

        <fieldset><legend>Categorías</legend>
          <div className="chips">
            <button type="button" aria-pressed={config.cats.length === ALL.length} onClick={() => update({ cats: ALL })}>Todas</button>
            {ALL.map((k) => <button type="button" key={k} aria-pressed={config.cats.length < ALL.length && config.cats.includes(k)} onClick={() => toggleCat(k)}>{CATEGORIES[k]}</button>)}
          </div>
          <p className="note">{cov === 27 ? `${BANK.filter((q) => (!config.level || q.level === config.level) && config.cats.includes(q.cat)).length} preguntas posibles.` : `Tu selección cubre ${cov} de las 27 letras. Las demás se completan con otra dificultad o categoría.`}</p>
        </fieldset>

        <fieldset><legend>Micrófono</legend>
          <div className="row">
            <Switch id="mic" checked={config.mic} onChange={(on) => { update({ mic: on }); if (on && mic.status !== 'granted') askMic(); }}>Jugar con la voz</Switch>
            <Switch id="phones" checked={config.headphones} onChange={(headphones) => update({ headphones })}><Headphones size={18} aria-hidden="true" />Uso auriculares</Switch>
            <button type="button" className="btn" disabled={!config.mic} onClick={() => setDialog('mic')}><Mic size={18} aria-hidden="true" />Probar micrófono</button>
          </div>
          {config.mic && mic.error ? <p className="note bad" role="alert"><MicOff size={18} aria-hidden="true" />{micMessage(mic.error)} Mientras tanto podés jugar con el teclado.</p>
            : <p className="note">{config.headphones ? 'Con auriculares, la música sigue de fondo mientras contestás.' : 'Con parlantes, la música se silencia mientras contestás para que no entre al micrófono.'}</p>}
        </fieldset>

        <fieldset><legend>Presentador y sonido</legend>
          <VoicePicker {...p} testVoice={testVoice} />
          <Volumes config={config} update={update} voiceFixed={config.engine === 'claude'} />
          <Switch id="rules" checked={config.rules} onChange={(rules) => update({ rules })}>Explicar las reglas al comenzar</Switch>
        </fieldset>
      </section>

      {dialog === 'mic' && <MicTest {...p} close={() => setDialog(null)} />}
      {dialog === 'history' && <Dialog title="Historial de partidas" onClose={() => setDialog(null)}><History history={history} best={best} clear={p.clearHistory} /><div className="dialog-actions"><button type="button" className="btn primary" onClick={() => setDialog(null)}>Cerrar</button></div></Dialog>}
    </main>
  );
}

export const micMessage = (why) => (why === 'denied' && Speaker.sandboxed
  ? 'El micrófono no está permitido acá. Abrí este juego en claude.ai desde Google Chrome, permití el micrófono y volvé a entrar.' : MIC_ERRORS[why] || '');

function VoicePicker({ config, update, speaker, testVoice, elevenKey, setElevenKey }) {
  const [el, setEl] = useState({ voices: [], status: '' });
  const voices = speaker.voices;
  const value = config.engine === 'claude' && speaker.claude ? 'claude' : config.engine === 'eleven' && el.voices.length ? `eleven:${config.elevenVoice}` : `browser:${speaker.voice?.voiceURI || ''}`;
  const pick = (v) => {
    const [engine, ...rest] = v.split(':'); const id = rest.join(':');
    if (engine === 'eleven') update({ engine, elevenVoice: id, elevenGender: el.voices.find((x) => x.id === id)?.gender || 'm' });
    else update(engine === 'claude' ? { engine } : { engine, voiceURI: id });
  };
  const connect = async () => {
    setEl({ voices: [], status: 'Conectando…' });
    try {
      const list = await speaker.elevenVoices(elevenKey.trim());
      setEl({ voices: list, status: list.length ? `${list.length} voces disponibles. Elegí una en la lista de arriba.` : 'Tu cuenta no tiene voces guardadas.' });
      const v = list.find((x) => x.id === config.elevenVoice) || list.find((x) => /argentin/i.test(x.accent + x.name)) || list[0];
      if (v) update({ engine: 'eleven', elevenVoice: v.id, elevenGender: v.gender });
    } catch (e) { setEl({ voices: [], status: `No se pudo conectar: ${e.message}.` }); }
  };
  const tried = useRef(false);
  useEffect(() => { if (elevenKey && config.engine === 'eleven' && !tried.current) { tried.current = true; connect(); } });

  return (
    <>
      <div className="pair">
        <label className="field" htmlFor="voice"><span>Voz</span>
          <select id="voice" value={value} onChange={(e) => pick(e.target.value)}>
            {speaker.claude && <optgroup label="Voz natural"><option value="claude">Voz natural de Claude (español neutro)</option></optgroup>}
            {el.voices.length > 0 && <optgroup label="ElevenLabs">{el.voices.map((v) => <option key={v.id} value={`eleven:${v.id}`}>{v.name}{v.accent && ` (${v.accent})`}</option>)}</optgroup>}
            <optgroup label="Voces de este navegador">
              {voices.length ? voices.map((v) => <option key={v.voiceURI} value={`browser:${v.voiceURI}`}>{v.name} ({v.lang})</option>) : <option value="browser:">No hay voces en español</option>}
            </optgroup>
          </select></label>
        <div className="field"><Slider id="rate" label="Ritmo" min={0.8} max={1.35} step={0.05} value={config.rate} format={(v) => `${v.toFixed(2)}×`} onChange={(rate) => update({ rate })} /></div>
      </div>
      <div className="row"><button type="button" className="btn" onClick={testVoice}><Volume2 size={18} aria-hidden="true" />Probar audio y voz</button>
        {speaker.problem && <p className="note bad">{speaker.problem}</p>}</div>
      {config.engine === 'browser' && !voices.some((v) => /es[-_]AR/i.test(v.lang)) && <p className="note">Este navegador no trae una voz argentina. Microsoft Edge incluye dos muy naturales y gratuitas, Elena y Tomás.</p>}
      {!Speaker.sandboxed && (
        <details className="eleven"><summary><KeyRound size={18} aria-hidden="true" />Usar una voz de ElevenLabs</summary>
          <p className="note">Pegá tu clave de API. Se guarda solo en esta pestaña y se envía únicamente a ElevenLabs. Cada partida consume caracteres de tu plan.</p>
          <div className="row"><input id="eleven-key" type="password" autoComplete="off" aria-label="Clave de API de ElevenLabs" value={elevenKey} onChange={(e) => setElevenKey(e.target.value)} />
            <button type="button" className="btn" disabled={!elevenKey.trim()} onClick={connect}>Conectar</button></div>
          {el.status && <p className="note" role="status">{el.status}</p>}
        </details>)}
    </>
  );
}

function MicTest({ listener, audio, setMic, close }) {
  const [heard, setHeard] = useState('');
  const [ok, setOk] = useState(false);
  const [error, setError] = useState('');
  const bar = useRef(null);
  useEffect(() => {
    let stream; let raf; let stop; let dead = false; let ctx;
    audio.setDuck('listening');
    (async () => {
      try { stream = await requestMic(); } catch (e) { if (!dead) { setError(e.reason); setMic({ status: 'error', error: e.reason }); } return; }
      if (dead) { stream.getTracks().forEach((t) => t.stop()); return; }
      setMic({ status: 'granted', error: '' });
      // Nivel real de entrada, leído del propio micrófono.
      ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const d = new Uint8Array(an.fftSize); let v = 0;
      const loop = () => {
        an.getByteTimeDomainData(d); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x - 128));
        v = Math.max(m / 90, v * 0.9); bar.current?.style.setProperty('--lv', Math.min(1, v)); raf = requestAnimationFrame(loop);
      }; loop();
      stop = listener.open({
        onInterim: setHeard,
        onFinal: (alts) => { setHeard(alts[0]); if (alts.some((t) => parseCommand(t, ['pass']))) { setOk(true); } },
        onFatal: (w) => { setError(w); setMic({ status: 'error', error: w }); },
      });
    })();
    return () => { dead = true; stop?.(); cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); ctx?.close(); audio.setDuck('full'); };
  }, [listener, audio, setMic]);
  return (
    <Dialog title="Prueba de micrófono" onClose={close}>
      {error ? <p className="note bad" role="alert"><MicOff size={18} aria-hidden="true" />{micMessage(error)}</p> : <>
        <p>Decí <strong>«pasapalabra»</strong> con tu voz normal.</p>
        <div className="meter" ref={bar} role="img" aria-label="Nivel del micrófono"><i /></div>
        <p className="heard-box" aria-live="polite">{heard ? `«${heard}»` : 'Escuchando…'}</p>
        {ok && <p className="note good"><Check size={18} aria-hidden="true" />Te escucho perfecto. ¡Listo para jugar!</p>}
      </>}
      <div className="dialog-actions"><button type="button" className="btn primary" onClick={close}>Listo</button></div>
    </Dialog>
  );
}

export function History({ history, best, clear }) {
  const [sure, setSure] = useState(false);
  if (!history.length) return <p>Todavía no jugaste ninguna partida en este navegador.</p>;
  const avg = history.reduce((a, r) => a + r.correct, 0) / history.length;
  return (
    <>
      <dl className="figures">
        <div><dt>Partidas</dt><dd>{history.length}</dd></div>
        <div><dt>Récord</dt><dd>{best?.correct ?? 0}</dd></div>
        <div><dt>Promedio de aciertos</dt><dd>{avg.toLocaleString('es-AR', { maximumFractionDigits: 1 })}</dd></div>
      </dl>
      <div className="table-wrap"><table>
        <thead><tr><th>Fecha</th><th>Nombre</th><th>Nivel</th><th className="n">Aciertos</th><th className="n">Errores</th><th className="n">Tiempo</th></tr></thead>
        <tbody>{history.map((r) => (
          <tr key={r.date} className={r === best ? 'is-best' : ''}>
            <td>{new Date(r.date).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</td>
            <td>{r.name}{r === best && <Trophy size={14} aria-label="Récord" />}</td><td>{LEVELS[r.level] || 'Mezclado'}</td>
            <td className="n">{r.correct}</td><td className="n">{r.wrong}</td><td className="n">{r.used} de {r.seconds} s</td>
          </tr>))}</tbody>
      </table></div>
      {clear && (sure ? <p className="row"><span>¿Borrar todo el historial y el récord?</span><button type="button" className="btn danger" onClick={() => { clear(); setSure(false); }}>Borrar</button><button type="button" className="btn ghost" onClick={() => setSure(false)}>Cancelar</button></p>
        : <button type="button" className="btn ghost" onClick={() => setSure(true)}><Trash2 size={18} aria-hidden="true" />Borrar historial</button>)}
    </>
  );
}
