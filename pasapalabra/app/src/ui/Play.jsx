import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AudioLines, Check, CirclePause, Flag, Home as HomeIcon, Keyboard, LoaderCircle, Mic, MicOff, Play as PlayIcon, RotateCcw, SendHorizontal, SkipForward, SlidersHorizontal, Trophy, X } from 'lucide-react';
import { CATEGORIES, LEVELS } from '../data/questions.js';
import { Rosco } from './Rosco.jsx';
import { Host } from './Host.jsx';
import { Backdrop } from './App.jsx';
import { Confetti } from './Confetti.jsx';
import { History, micMessage } from './Home.jsx';
import { Dialog, FullscreenButton, Volumes, useVoiceCommand } from './bits.jsx';

const MODES = {
  speaking: ['Habla el presentador', AudioLines], opening: ['Abriendo el micrófono', Mic], listening: ['Te escucho, hablá ahora', Mic],
  processing: ['Procesando tu respuesta', LoaderCircle], typing: ['Escribí tu respuesta', Keyboard], idle: ['Atención', AudioLines],
};

export function Play(props) {
  const { game, leave, audio, speaker, config, update } = props;
  const s = useSyncExternalStore(game.subscribe, game.getState);
  const [mixer, setMixer] = useState(false);
  const level = useCallback(() => (config.engine === 'eleven' && !speaker.problem ? audio.voiceLevel() : null), [audio, config.engine, speaker]);

  useEffect(() => { // cambiar de pestaña pausa la partida: el navegador frena el audio en segundo plano
    const f = () => { if (document.hidden) game.command('pause'); };
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, [game]);
  useEffect(() => { // mantiene la pantalla encendida mientras se juega
    let lock; navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, [game]);

  if (s.phase === 'finished') return <Results {...props} s={s} level={level} />;

  const cur = s.letters[s.index];
  const count = (k) => s.letters.filter((l) => l.status === k).length;
  const correct = count('correct'); const wrong = count('wrong');
  const speaking = s.mode === 'speaking';
  const mood = s.flash?.ok ? 'happy' : s.flash?.ok === false ? 'sad' : s.mode === 'listening' ? 'listen' : speaking ? 'talk' : 'idle';
  const low = s.timeLeft <= 20000;
  const [modeText, ModeIcon] = s.paused ? ['Partida en pausa', CirclePause] : MODES[s.mode];

  return (
    <main className={`stage play ${low ? 'low' : ''}`} data-mode={s.mode}>
      <Backdrop mood={s.flash?.ok ? 'ok' : s.flash?.ok === false ? 'bad' : low ? 'tense' : 'calm'} />
      <header className="topbar">
        <strong>El Rosco</strong><span className="who">{game.name}</span>
        <button type="button" className="icon-btn" aria-expanded={mixer} aria-label="Volúmenes" title="Volúmenes" onClick={() => setMixer(!mixer)}><SlidersHorizontal size={20} /></button>
        <FullscreenButton />
        <button type="button" className="icon-btn" onClick={() => game.command('end')} aria-label="Terminar partida" title="Terminar partida"><Flag size={20} /></button>
        {mixer && <div className="mixer"><Volumes config={config} update={update} voiceFixed={config.engine === 'claude'} /></div>}
      </header>

      <section className="wheel">
        <Rosco letters={s.letters} index={s.index} spin={s.phase === 'intro'}>
          <Host gender={speaker.gender} mood={mood} speaking={speaking} level={config.engine === 'eleven' ? level : undefined} />
          {s.flash && <div key={s.flash.id} className={`flash ${s.flash.ok ? 'ok' : s.flash.pass ? 'pass' : 'bad'}`}>
            {s.flash.ok ? <Check /> : s.flash.pass ? <SkipForward /> : <X />}<span>{s.flash.time ? '¡Tiempo!' : s.flash.pass ? 'Pasapalabra' : s.flash.answer}</span></div>}
        </Rosco>
      </section>

      <section className="panel">
        <div className="score">
          <Clock ms={s.timeLeft} total={game.total} on={s.clockOn} />
          <dl>
            <div className="ok"><dt>Correctas</dt><dd key={`c${correct}`}>{correct}</dd></div>
            <div className="bad"><dt>Incorrectas</dt><dd key={`w${wrong}`}>{wrong}</dd></div>
            <div className="pend"><dt>Pendientes</dt><dd>{27 - correct - wrong}</dd></div>
          </dl>
        </div>

        <article className="question">
          {cur && s.showClue && !s.paused ? (
            <div key={s.index} className="q-in">
              <header><b>{cur.letter}</b><div><h2>{cur.q.starts ? `Empieza con la ${cur.letter}` : `Contiene la ${cur.letter}`}</h2><p>{CATEGORIES[cur.q.cat]}, nivel {LEVELS[cur.q.level].toLowerCase()}</p></div></header>
              <p className="clue">{cur.q.clue}.</p>
            </div>
          ) : <p className="host-line">{s.paused ? 'La definición se oculta durante la pausa.' : s.line || '…'}</p>}
        </article>

        <div className={`status ${s.paused ? 'paused' : s.mode}`} role="status">
          <span className="lamp"><ModeIcon size={24} aria-hidden="true" /></span>
          <div><strong>{modeText}</strong><span>{s.heard && !speaking ? `«${s.heard}»` : speaking && s.showClue && !s.reading ? s.line : s.hint || (s.micError ? 'El micrófono no está disponible.' : '')}</span></div>
          <i className="bars" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <b key={i} style={{ '--k': i }} />)}</i>
        </div>

        <Controls game={game} s={s} />
        {s.micError && <p className="note bad" role="alert"><MicOff size={18} aria-hidden="true" />{micMessage(s.micError)}</p>}
      </section>

      {s.paused && !s.confirming && <Dialog title="Partida en pausa" onClose={() => game.command('resume')}>
        <p>{s.micOn ? 'Decí «continuar» para volver, o «terminar partida» para cerrar.' : 'El reloj está detenido.'}</p>
        <Volumes config={config} update={update} voiceFixed={config.engine === 'claude'} />
        <div className="dialog-actions"><button type="button" className="btn ghost" onClick={() => game.command('end')}>Terminar partida</button><button type="button" className="btn primary" autoFocus onClick={() => game.command('resume')}><PlayIcon size={20} aria-hidden="true" />Continuar</button></div>
      </Dialog>}
      {s.confirming && <Dialog title="¿Terminar la partida?" onClose={() => game.command('no')}>
        <p>{s.micOn ? 'Decí «sí» o «no».' : 'Las letras que falten quedan sin responder.'}</p>
        <div className="dialog-actions"><button type="button" className="btn ghost" onClick={() => game.command('no')}>No, seguir jugando</button><button type="button" className="btn danger" onClick={() => game.command('yes')}>Sí, terminar</button></div>
      </Dialog>}
      {s.phase === 'intro' && !s.paused && <button type="button" className="btn ghost skip-intro" onClick={() => game.command('skip')}><SkipForward size={18} aria-hidden="true" />Saltar</button>}
    </main>
  );
}

function Clock({ ms, total, on }) {
  const sec = Math.ceil(ms / 1000);
  return (
    <div className={`clock ${on ? 'run' : ''} ${sec <= 10 ? 'crit' : ''}`} role="timer" aria-label={`${sec} segundos`}>
      <div className="digits" key={sec <= 10 ? sec : 'x'}><span aria-hidden="true">888</span><b>{String(sec).padStart(3, '!')}</b></div>
      <div className="track"><i style={{ transform: `scaleX(${ms / total})` }} /></div>
      <small>{on ? 'Corre el tiempo' : 'Reloj detenido'}</small>
    </div>
  );
}

function Controls({ game, s }) {
  const [text, setText] = useState('');
  const input = useRef(null);
  useEffect(() => { if (s.mode === 'typing' && !s.paused && !s.confirming) input.current?.focus(); }, [s.mode, s.paused, s.confirming]);
  useEffect(() => setText(''), [s.index]);
  useEffect(() => { // empezar a tipear en cualquier lado lleva al campo de respuesta
    const f = (e) => { if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT/.test(document.activeElement?.tagName)) input.current?.focus(); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  const playing = s.phase === 'playing' && !s.paused && !s.confirming;
  const live = playing && (s.reading || ['listening', 'processing', 'typing', 'opening'].includes(s.mode));
  return (
    <>
      <form className="answer" onSubmit={(e) => { e.preventDefault(); game.submit(text); setText(''); }}>
        <button type="button" className={`icon-btn mic ${s.micOn ? 'on' : ''}`} aria-pressed={s.micOn} disabled={!playing} onClick={() => game.setMic(!s.micOn)} aria-label={s.micOn ? 'Apagar micrófono' : 'Encender micrófono'} title={s.micOn ? 'Apagar micrófono' : 'Encender micrófono'}>{s.micOn ? <Mic size={22} /> : <MicOff size={22} />}</button>
        <input ref={input} id="answer" type="text" value={text} onChange={(e) => setText(e.target.value)} disabled={!playing} autoComplete="off" autoCorrect="off" spellCheck="false" aria-label="Respuesta por teclado" placeholder={s.micOn ? 'O escribila acá' : 'Escribí tu respuesta'} />
        <button type="submit" className="icon-btn" disabled={!live || !text.trim()} aria-label="Enviar respuesta" title="Enviar respuesta"><SendHorizontal size={22} /></button>
      </form>
      <div className="controls">
        <button type="button" className="btn pass" disabled={!live} onClick={() => game.command('pass')}>Pasapalabra</button>
        <button type="button" className="btn" disabled={!live} onClick={() => game.command('repeat')}><RotateCcw size={18} aria-hidden="true" />Repetir</button>
        <button type="button" className="btn" onClick={() => game.command('pause')}><CirclePause size={18} aria-hidden="true" />Pausa</button>
      </div>
    </>
  );
}

const REASON = { complete: '¡Completaste el rosco!', time: 'Se terminó el tiempo', ended: 'Partida terminada' };

function Results({ s, game, leave, start, speaker, audio, listener, history, best, mic, config, level }) {
  const r = s.result;
  const wrong = s.letters.filter((l) => l.status === 'wrong');
  const open = s.letters.filter((l) => l.status === 'idle' || l.status === 'passed');
  const right = s.letters.filter((l) => l.status === 'correct');
  const [tab, setTab] = useState(wrong.length ? 'wrong' : open.length ? 'open' : 'right');
  const voiceOn = Boolean(s.closed) && s.micOn && mic.status === 'granted';
  useVoiceCommand(voiceOn, { listener, audio, allowed: ['start'], onCommand: start });
  const tabs = [['wrong', 'Falladas', wrong], ['open', 'Sin responder', open], ['right', 'Acertadas', right], ['history', 'Historial', history]];
  const list = tabs.find(([k]) => k === tab)[2];
  const party = r.record || (r.reason === 'complete' && r.correct >= 14);
  return (
    <main className="stage results">
      <Backdrop mood={party ? 'win' : 'calm'} />
      {party && <Confetti />}
      <section className="wheel"><Rosco letters={s.letters}><Host gender={speaker.gender} mood={s.mode === 'speaking' ? 'talk' : 'happy'} speaking={s.mode === 'speaking'} level={config.engine === 'eleven' ? level : undefined} /></Rosco>
        <p className="host-line" aria-live="polite">{s.mode === 'speaking' ? s.line : voiceOn ? 'Decí «empezar» para jugar otra vez.' : '\u00a0'}</p></section>
      <section className="panel">
        <header className="res-head"><h1>{REASON[r.reason]}</h1>{r.record && <p className="record"><Trophy size={20} aria-hidden="true" />Nuevo récord personal</p>}</header>
        <dl className="figures">
          <div className="ok"><dt>Correctas</dt><dd>{r.correct}</dd></div><div className="bad"><dt>Incorrectas</dt><dd>{r.wrong}</dd></div><div className="pend"><dt>Sin responder</dt><dd>{r.unanswered}</dd></div>
          <div><dt>Aciertos</dt><dd>{Math.round((r.correct / 27) * 100)}<small>%</small></dd></div><div><dt>Tiempo usado</dt><dd>{r.used}<small>de {r.seconds} s</small></dd></div><div><dt>Récord</dt><dd>{best?.correct ?? 0}<small>de 27</small></dd></div>
        </dl>
        <div className="tabs" role="tablist">{tabs.map(([k, t, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t} <b>{l.length}</b></button>)}</div>
        <div className="review" role="tabpanel">
          {tab === 'history' ? <History history={history} best={best} /> : list.length ? <ul>{list.map((l) => (
            <li key={l.letter} className={l.status}><b>{l.letter}</b><div><p>{l.q.clue}.</p><strong>{l.q.answer}</strong>{l.status === 'wrong' && <span>Dijiste «{l.given}»</span>}</div></li>))}</ul>
            : <p className="empty">{tab === 'wrong' ? 'No te equivocaste en ninguna.' : tab === 'open' ? 'Respondiste todas las letras.' : 'Esta vez no hubo aciertos.'}</p>}
        </div>
        <div className="dialog-actions"><button type="button" className="btn ghost" onClick={leave}><HomeIcon size={18} aria-hidden="true" />Volver al inicio</button><button type="button" className="btn primary" onClick={start}><PlayIcon size={20} aria-hidden="true" />Jugar otra vez</button></div>
      </section>
    </main>
  );
}
