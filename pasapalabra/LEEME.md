# El Rosco

Juego de preguntas con voz, inspirado en el rosco final de los concursos de palabras de la televisión.
El presentador lee, el micrófono se abre solo, contestás hablando y el juego valida la respuesta.

`index.html` es el juego completo en un solo archivo. `app/` es el código fuente (React + Vite).
Es independiente del proyecto de Godot (`.gdignore` evita que el editor lo importe).

## Jugar

Usá **Google Chrome** o **Microsoft Edge** en una computadora, con conexión a internet (el reconocimiento de voz del navegador la necesita).
El micrófono requiere `localhost` o HTTPS:

- **En tu computadora, con Python:** desde esta carpeta, `python3 -m http.server 8000` y abrí <http://localhost:8000>.
- **Con Node:** `cd app && npm install && npm run build && npm start`.
- **Publicado:** subí `index.html` a cualquier hosting HTTPS. Con GitHub Pages activado sobre la raíz del repositorio queda en `/pasapalabra/`.

Abrir `index.html` con doble clic también funciona, pero Chrome vuelve a pedir permiso de micrófono a cada rato.

## Comandos de voz

| Decís | Pasa |
| --- | --- |
| «Empezar» | Arranca la partida (inicio y resultados) |
| «Pasapalabra» o «paso» | Deja la letra pendiente |
| «Repetir» | Vuelve a leer la pregunta |
| «Pausa» / «Continuar» | Detiene y reanuda |
| «Terminar partida» | Pide confirmación: «sí» o «no» |

Los comandos se escuchan cuando el micrófono está abierto, es decir, en tu turno. Mientras habla el presentador está cerrado
para que no se escuche a sí mismo: en ese momento usá los botones. También se pueden escribir en el campo de respuesta.

## Voz del presentador

- **Navegador:** elige sola la mejor voz en español, con prioridad para las argentinas. Edge trae dos muy naturales: Elena y Tomás.
- **ElevenLabs:** pegá tu clave en «Usar una voz de ElevenLabs». Queda solo en la pestaña abierta.
- **Claude:** solo en la versión publicada como artifact de claude.ai.

## Cómo está hecho

| Archivo (`app/src/`) | Qué hace |
| --- | --- |
| `data/bank.txt` | Banco de preguntas, una por línea, fácil de editar |
| `engine/Game.js` | Director de la partida: coordina voz, micrófono, música y reloj |
| `engine/match.js` | Validación de respuestas y comandos (fonética rioplatense) |
| `engine/phrases.js` | Libreto del presentador |
| `audio/AudioEngine.js` | Música y efectos originales, sintetizados en vivo |
| `audio/Speaker.js`, `audio/Listener.js` | Síntesis y reconocimiento de voz |

`npm test` valida el banco (cantidad por letra y nivel, letra correcta, definiciones que no revelen la respuesta), la validación
y la coordinación. `npm run build && npm run e2e` juega una partida entera en Chromium (requiere Playwright).
