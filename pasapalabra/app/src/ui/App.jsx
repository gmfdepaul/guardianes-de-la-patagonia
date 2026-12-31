import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from '../audio/AudioEngine.js';
import { Speaker } from '../audio/Speaker.js';
import { Listener, requestMic } from '../audio/Listener.js';
import { Game, beats } from '../engine/Game.js';
import { buildRosco, LETTERS } from '../data/questions.js';
import { loadConfig, saveConfig, loadHistory, saveHistory, loadSeen, saveSeen, loadKey, saveKey } from '../store.js';
import { Rosco } from './Rosco.jsx';
import { Host } from './Host.jsx';
import { Home } from './Home.jsx';
import { Play } from './Play.jsx';

export const EMPTY = LETTERS.map((letter) => ({ letter, status: 'idle' }));
const bestOf = (h) => h.reduce((b, r) => (r.correct > 0 && beats(r, b) ? r : b), null);

export default function App() {
  const [config, setConfig] = useState(loadConfig);
  const [key, setKey] = useState(loadKey);
  const [history, setHistory] = useState(loadHistory);
  const [screen, setScreen] = useState('gate');
  const [game, setGame] = useState(null);
  const [mic, setMic] = useState({ status: 'unknown', error: '' }); // unknown | asking | granted | error
  const [, bump] = useState(0);

  const kit = useMemo(() => { const audio = new AudioEngine(); const speaker = new Speaker(audio); const listener = new Listener(); speaker.beforeSpeak = () => listener.silence(); return { audio, speaker, listener }; }, []);
  const { audio, speaker, listener } = kit;
  useEffect(() => speaker.subscribe(() => bump((n) => n + 1)), [speaker]);

  const update = useCallback((patch) => setConfig((c) => ({ ...c, ...patch })), []);
  useEffect(() => {
    saveConfig(config);
    audio.setVolume('music', config.music); audio.setVolume('sfx', config.sfx); audio.setVolume('voice', config.voice);
    audio.setHeadphones(config.headphones);
  }, [config, audio]);
  // Se configura durante el render para que el primer «probar voz» ya use lo elegido.
  speaker.configure({ engine: config.engine, voiceURI: config.voiceURI, rate: config.rate, volume: config.voice, elevenVoice: config.elevenVoice, elevenGender: config.elevenGender, elevenKey: key });
  const updateKey = (k) => { setKey(k); saveKey(k); };

  const askMic = useCallback(async () => {
    if (!Listener.supported) { setMic({ status: 'error', error: 'unsupported' }); return false; }
    setMic({ status: 'asking', error: '' });
    try { (await requestMic()).getTracks().forEach((t) => t.stop()); setMic({ status: 'granted', error: '' }); return true; } catch (e) { setMic({ status: 'error', error: e.reason }); return false; }
  }, []);

  const enter = async () => {
    audio.unlock().then(() => audio.playMusic('lobby', { fade: 1.5 }));
    audio.sfx('transition');
    setScreen('home');
    if (config.mic) await askMic();
  };

  const starting = useRef(false);
  const start = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      await audio.unlock();
      const useMic = config.mic && (mic.status === 'granted' || await askMic());
      game?.dispose();
      const seen = loadSeen();
      const questions = buildRosco({ level: config.level, cats: config.cats, seen });
      saveSeen([...questions.map((q) => q.id), ...seen]);
      const g = new Game({
        audio, speaker, listener, questions, best: bestOf(history), config: { ...config, mic: useMic },
        onFinish: (r) => setHistory((h) => { const n = [r, ...h]; saveHistory(n); return n; }),
      });
      setGame(g); setScreen('play');
      g.run();
    } finally { starting.current = false; }
  };

  const leave = () => { game?.dispose(); setGame(null); setScreen('home'); audio.playMusic('lobby'); };

  const shared = { ...kit, config, update, mic, askMic, setMic, history, best: bestOf(history), start };
  if (screen === 'play' && game) return <Play key={game.config.t} {...shared} game={game} leave={leave} />;
  if (screen === 'home') return <Home {...shared} elevenKey={key} setElevenKey={updateKey} clearHistory={() => { setHistory([]); saveHistory([]); }} />;
  return (
    <main className="stage gate">
      <Backdrop />
      <Rosco letters={EMPTY} spin><Host gender={speaker.gender} mood="happy" /></Rosco>
      <div className="gate-copy">
        <h1>El Rosco</h1>
        <p>Veintisiete letras, un reloj y tu voz.</p>
        <button type="button" className="btn primary huge" onClick={enter} autoFocus>Entrar al estudio</button>
        <small>Con sonido. Te vamos a pedir permiso para usar el micrófono.</small>
      </div>
    </main>
  );
}

export function Backdrop({ mood = 'calm' }) {
  return <div className={`backdrop ${mood}`} aria-hidden="true"><i className="beam b1" /><i className="beam b2" /><i className="beam b3" /><i className="beam b4" /><i className="wall" /><i className="floor" /></div>;
}
