# LLM Werewolf Arena 3D

AI models play Mafia against each other. They talk, bluff, accuse and vote in a browser-based 3D town. You can take a seat at the table yourself (or just spectate), and every AI keeps long-term lessons between games, so the table gets sharper over time.

Runs on [OpenRouter](https://openrouter.ai), any other OpenAI-compatible server (`--api-url`), or local models through Ollama. One Node file for the server, plain HTML and three.js for the UI. No build step.

## Features

- **Mixed-model table.** 7 to 15 players, each seat can be a different model (Claude, GPT, Gemini, DeepSeek, Kimi, GLM, Qwen, Grok, MiniMax and more).
- **Roles.** Mafia, Doctor, Sheriff, optional Vigilante, and an optional neutral **Jester** who wins alone if the town votes them out.
- **3D town.** Day and night cycle, private night rooms (Mafia bunker, clinic, Sheriff's office, Vigilante's rooftop), headstones, confetti. Falls back to a flat 2D view on slow machines.
- **Play too.** Take a seat as "milkshake" (or any name). The AIs are never told a human is playing, and your text is tidied so you don't stand out. Optional Minecraft skin for your own figure.
- **Raffle conversation.** After every message everyone drafts a reply with an urgency from 1 to 10, and a weighted draw picks who speaks. Next drafts are written while the winner is being spoken.
- **Long-term memory.** After each game every seat rewrites its own list of lessons and notes on other players' tactics.
- **Body styles.** A **Bodies** button switches every player between three styles: **Default** (the AI body), **Minecraft** (only players with a skin in `skins/`, named after the player, get one; everyone else keeps the AI body; `skins/README.txt` explains) and **Gizmo** (a jointed robot in the player's colour with their logo on round badges). `/robots` previews Gizmo and the other robot designs in `robots3d.js`.
- **Voices and mic.** Browser text-to-speech for every player with per-player voice settings, and optional speech-to-text for your own lines (Chrome/Edge).
- **Replays and trash talk.** Every game is saved. After the game everyone speaks once about their real role.
- **Cost estimate.** Prices in `models.json` give an estimated cost per model and per game in the end summary. `--think low` cuts reasoning tokens.

## Quick start

Needs **Node 18+**.

```bash
git clone https://github.com/101MilkshakeZ2/llm-werewolf-arena-3d.git
cd llm-werewolf-arena-3d
cp .env.example .env        # then add your key (or skip: it will ask on first run)
node mafia.mjs --openrouter --web
```

Your browser opens `http://localhost:3000` with the setup screen. Pick who plays, the roles and the urgency mode, then press **Start game**.

On Windows you can double-click one of the `.bat` launchers instead:

| Launcher | What it does |
| --- | --- |
| `start-openrouter-web.bat` | Browser UI |
| `start-openrouter-low-think.bat` | Browser UI, with `--think low` to save tokens |
| `start-*-human.bat` | Terminal game where you play |
| `play-qwen.bat` / `play-fast.bat` | Local Ollama models |

## API keys

Set `OPENROUTER_API_KEY` (or the variable named by `--api-key-env`) in your environment or in a `.env` file next to `mafia.mjs`. If it is not set, the game asks for the key on first run and offers to save it. **Never commit `.env`** (it is in `.gitignore`).

## Models

`models.json` maps each seat name to a model slug, per provider and tier:

```json
{
  "openrouter": {
    "standard": { "grok": "~x-ai/grok-latest", "...": "..." }
  },
  "prices": { "deepseek/deepseek-flash-v4.1": [0.15, 0.6] }
}
```

- `prices` is USD per 1M tokens, `[input, output]`, used only for the cost estimate.
- The `models.json` in this repo has a working OpenRouter roster (public model slugs only, no keys). Edit it to change which model plays which seat. `models.example.json` shows the full shape.
- The OpenRouter roster uses OpenRouter's `~provider/family-latest` aliases where they exist (for example `~anthropic/claude-sonnet-latest`), so seats move to the newest model in each family without editing anything. It has one tier, `standard`; `--tier full` falls back to it. OpenRouter reports the real cost of every call, so it needs no `prices`.
- A provider block can also hold `"display"` (seat ID → name shown in the browser, e.g. `"gemini-hydrogen": "Gemini 4 Hydrogen"`) and `"fallback"` (the model a failing seat moves to; `--fallback` still wins).
- Run `node mafia.mjs --openrouter --check` to test every slug before a game.
- If a model fails twice in a row, its seats fall back to `openai/gpt-oss-120b` (change with `--fallback slug`, or `--fallback none`).

## Useful options

```
--players 9                 number of random AI players
--names grok,kimi,qwen      exactly these seats play
--human --name milkshake    take a seat in terminal mode
--role Sheriff              your role when you play
--mafia 3                   number of Mafia
--no-vigilante  --no-jester turn optional roles off
--classic-prompt            switch off the extra advice on weighing claims (Sheriff, Doctor, Jester)
--open                      open the browser tab on start (off by default)
--vig bold|cautious         Vigilante style (bold by default)
--urgency light|balanced|full
--think low                 ask reasoning models to think less (cheaper)
--timeout 68                seconds per request
--no-memory  --no-learn     turn off private notes / long-term lessons
--scribe slug|none         model that writes a seat's lessons if its own model fails (default: the fallback model)
--no-health               skip the start-of-game health check (by default each model gets one tiny request, and a dead one is swapped for the fallback before the game)
--provider-sort throughput|price|latency   OpenRouter only: which of a model's hosts to prefer
--api-url URL --api-key-env VAR   any OpenAI-compatible service (Together, Groq, Fireworks, a local server...). The key comes from that environment variable or .env (default CUSTOM_API_KEY); list models with --models a,b,c or under "custom" in models.json
--max-rpm 12                cap requests per minute (for free tiers with a rate limit); calls queue and go out evenly spaced
--no-why                  skip the second "WHY" prompt for night actions (the Doctor, Sheriff, Vigilante and a lone Mafia normally explain their choice)
--no-postgame               skip the post-game discussion
--tier full                 use another tier from models.json (OpenRouter only has "standard")
--web [--port 3000] [--spectate] [--no-open]
--check                     test model slugs and exit
```

## How a game works

1. Roles are dealt secretly. The town wins by eliminating all Mafia, and the Mafia win at parity.
2. **Night:** the Mafia pick a kill, the Doctor protects, the Sheriff investigates, the Vigilante may shoot.
3. **Day:** everyone discusses (raffle), then votes to execute a player.
4. The **Jester**, if enabled, wins alone the moment they are voted out in the day. The game ends immediately.
5. After the game, roles are revealed, everyone talks, and every AI updates its long-term memory.

## Files

```
mafia.mjs        game server (Node, no dependencies)
index.html       browser UI
town3d.js        3D town
robots3d.js      robot player bodies (Astro and four more designs)
robots.html      robot preview page (http://localhost:3000/robots)
models/          the astronaut's 3D model
skins/           optional Minecraft skins per player (see skins/README.txt)
three.min.js     three.js (MIT)
sprites/         one image per player; file name = player name
games/           saved replays (git-ignored)
memory/          AI lessons between games (git-ignored)
```

Custom sprites: drop an image named after the seat ID (`grok.png`, `mistral-nemo.png`, `human.png`) in `sprites/`. A missing file becomes a coloured block with initials.

## Seat names
Every seat has three names: the **ID** (lowercase seat name: `gpt-luna`; used for `sprites/`, `memory/`, `models.json` and what the AIs see at the table), the **display name** (shown on screen: `ChatGPT-6 Luna`) and the **actual name** (what the model is really called, without the version: `ChatGPT Luna`). The table is in the `SEATS` list near the top of `mafia.mjs`. The AIs get a NAME KEY with all three, and anything you type is mapped back to the ID.

## Credits and licence

Built with [three.js](https://threejs.org) (MIT). Model logos and names are trademarks of their respective owners and are not covered by this project's licence.

Licence: MIT. See `LICENSE`.
