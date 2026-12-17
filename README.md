# Akin

**A**utonomous **K**nowledge **I**nteraction **N**ode — a self-hosted, browser-based voice assistant that runs from a single HTML file. No app store, no account, no cloud dependency required. Point an old Chromebook (or any modern browser) at it, and it'll listen, look things up, and talk back.

Say the wake word, ask a question out loud (or type it), and Akin answers — spoken and on screen. It can also notice when someone walks up to the screen and greet them first.

## Features

- **Voice in, voice out** — uses the browser's built-in speech recognition and text-to-speech. No API keys required for basic use.
- **Configurable name** — rename the assistant from "Akin" to anything you like; every prompt, greeting, and wake-word check updates automatically.
- **Wake word** — say the assistant's name to interrupt it mid-answer, or ask a question hands-free in one breath ("Akin, what's the weather?"). Say "Akin, stop" (or quiet/cancel/never mind/that's enough) to just halt playback without asking anything new.
- **Pluggable answer providers** — pick where answers come from, per device, in Settings:
  - **DuckDuckGo + Wikipedia** (default) — free, no key, good for encyclopedic questions.
  - **Claude** — full conversational AI with memory. Needs an Anthropic API key.
  - **Google** — Programmable Search results. Needs a Google API key + search engine ID.
  - **Custom URL** — point it at anything that returns text or JSON, including your own search/AI proxy (see `ddg-worker-v5.js` for a Cloudflare Worker example that combines real search with free AI). If the JSON reply also says where the answer came from, set the optional source field and it's shown under each answer (for example `trail` with [the Librarian](https://github.com/unixabg/the-librarian), an offline library assistant that cites its sources).
  - **Local AI** — talk to any OpenAI-compatible server on your own network (Ollama, LM Studio, llama.cpp, vLLM).
- **Presence greeting** — optional on-device person detection (TensorFlow.js, runs locally, no video ever uploaded) greets people who walk up and opens the mic for them.
- **Debug log** — a toggle in Settings shows exactly what was heard, how it was cleaned up, which URLs were called, and what came back. Useful for diagnosing anything that misbehaves.
- **Optional server-side logging** — when served by the included `akin-server.py`, Akin can save the photo that triggered a greeting and/or a transcript of each conversation, entirely on your own machine.

## Quick start

1. Put `akin-assistant.html` and `akin-server.py` in the same folder.
2. Run the server:
   ```
   python3 akin-server.py [port]
   ```
   (defaults to port 8000; standard library only, nothing to install)
3. Open the printed URL — e.g. `http://localhost:8000/akin-assistant.html` — in Chrome. Chrome (and Chromium-based browsers) has the best support for the speech APIs this project uses; Safari mostly works; Firefox currently lacks speech recognition support by default.
4. Allow the microphone when prompted, and start talking.

You don't strictly need `akin-server.py` — any static file host works (GitHub Pages, Netlify, `python3 -m http.server`, etc.) — but photo/conversation logging and mixed-content-free Local AI setups are easiest with it. Note: opening the HTML file directly from disk (`file://`) will *not* work correctly in Chrome due to browser security restrictions on local origins; it must be served over `http://` or `https://`.

## Configuration

All settings live in the gear-icon panel in the top right and are saved per browser (via `localStorage`), so each device configures independently. Nothing is written to disk by the browser itself.

Key settings:

| Setting | What it does |
|---|---|
| Robot name | Renames the assistant everywhere — prompts, greetings, wake-word matching |
| Listen for its name (wake word) | Keeps the mic open in the background so you can say the name to interrupt or ask hands-free |
| Listening patience | How long a silence Akin waits through before deciding you're done talking |
| Answer source | Which provider answers questions (see Features above) |
| Voice / speed / pitch | Which system voice speaks, and how |
| Maximum spoken answer length | Caps how long an answer can run, trimmed at a sentence boundary |
| Presence / greeting | Turns on the camera-based greeting, and lets you customize the greeting phrase (use `{name}` as a placeholder) |
| Save a photo of who it greets | Requires `akin-server.py`; saves the triggering frame to `snapshots/` |
| Log conversations to the server | Requires `akin-server.py`; appends each Q&A to a daily file in `conversations/` |
| Show debug log | Reveals a live log of recognition, cleanup, and provider requests under the chat |

## Privacy notes

- Speech recognition and synthesis are handled by the browser (Chrome sends audio to Google's speech service to transcribe it — that's inherent to the Web Speech API, not something this project adds).
- Presence detection runs entirely on-device via TensorFlow.js; camera video is never uploaded anywhere.
- Snapshot and conversation logging are both off by default, and when enabled, data goes only to your own `akin-server.py` instance — never to a third party. If you enable these where other people (especially minors) will be recorded or transcribed, tell them.
- API keys for Claude/Google/Local AI are stored in browser `localStorage`, in plain text, scoped to the page's origin.

## Known limitations

- **Wake-word detection is transcript-based, not acoustic.** It checks the name against what Chrome's speech recognizer transcribed, rather than using a dedicated wake-word engine. This is simpler to run (no extra models or servers) but less robust than purpose-built tools — pronunciation, background noise, and the speaker's own volume (Akin can pick up its own voice through the mic) all affect reliability. Lowering the speaker volume or using headphones/a directional mic improves this.
- **DuckDuckGo's free Instant Answer API only covers encyclopedic topics.** It has no live weather, news, or general web results. For broader answers, use the Custom URL provider with your own search proxy (see `ddg-worker-v5.js`), the Google provider, or an AI provider.
- **Firefox does not support the wake word or voice input** by default (its speech recognition implementation is disabled behind a flag). Typed questions and spoken answers still work.
- Chrome has a known bug where very long spoken answers can stall mid-sentence; this project works around it, but it's a browser-level quirk worth knowing about if you fork this for another engine.

## Project files

- `akin-assistant.html` — the assistant itself. Single file, no build step.
- `akin-server.py` — optional local server (stdlib only) that serves the page and accepts snapshot/conversation logging.
- `ddg-worker-v5.js` — an optional Cloudflare Worker that proxies real DuckDuckGo search results, with free Workers AI composing spoken answers from them. Deploy separately; point the Custom URL provider at it.
- `.gitignore` — excludes runtime data (`conversations/`, `snapshots/`) and common scratch/OS/editor files from version control.

## License

GPLv3. See the license header in `akin-assistant.html` and `akin-server.py`, or the full text at <https://www.gnu.org/licenses/gpl-3.0.html>.

## Contributing

This started as a small personal/classroom project and grew feature by feature — see the changelog comment at the top of `akin-assistant.html` for its history. Issues, forks, and pull requests are welcome; if you rename or re-theme it, please keep the GPLv3 notices intact.
