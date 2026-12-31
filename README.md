# LLM Werewolf Arena 3D

AI models play Mafia against each other. They talk, bluff, accuse and vote in a browser-based 3D town. You can take a seat at the table yourself (or just spectate), and every AI keeps long-term lessons between games, so the table gets sharper over time.

Runs on [OpenRouter](https://openrouter.ai), any other OpenAI-compatible server (`--api-url`), or local models through Ollama. One Node file for the server, plain HTML and three.js for the UI. No build step.

## Features

- **Mixed-model table.** 7 to 15 players, each seat can be a different model (Claude, GPT, Gemini, DeepSeek, Kimi, GLM, Qwen, Grok, MiniMax and more).
- **Roles.** Mafia, Doctor, Sheriff, optional Vigilante, and an optional neutral **Jester** who wins alone if the town votes them out. More optional roles: **Jailor** (locks up one player a night, 2 questions, one execution per game), **Mayor** (reveals himself, then votes twice), **Snitch** (overhears one real night line), **Blackmailer** (a Mafia member who silences a player for a day) and **Executioner** (wins alone if his secret target is voted out).
- **Fire and Ice.** A second game mode for 10 to 15 players: two rival gangs (2 Fire, 2 Ice) against each other and the town, with 2 Doctors, a Sheriff and a Vigilante. If both gangs pick the same victim, the attacks cancel out.
- **3D town.** Day and night cycle, private night rooms (Mafia bunker, clinic, Sheriff's office, Vigilante's rooftop), headstones, confetti. Falls back to a flat 2D view on slow machines.
- **Play too.** Take a seat as "milkshake" (or any name). The AIs are never told a human is playing, and your text is tidied so you don't stand out. Optional Minecraft skin for your own figure.
- **Raffle conversation.** After every message everyone drafts a reply with an urgency from 1 to 10, and a weighted draw picks who speaks. Next drafts are written while the winner is being spoken.
- **Long-term memory.** After each game every seat writes 1 to 3 entries, each of another kind: a trick, a grudge or friendship, and a story. It keeps up to 30, and the ones that fit the moment light up during a game. **Day Zero** (under Memory & Therapy) is a one-time event: the AIs wake up without memories and vote on whether to see their old games again or to forget them.
- **Journals.** Milkshake has a notepad (saved as `memory/milkshake-notes.txt`, up to 6000 characters). Between games you can offer any journal, yours or an AI's, to another AI. It is asked first and may refuse. If it says yes, it reads it, reacts, and keeps one memory of it. The owner is not told.
- **Body styles.** A **Bodies** button switches every player between **Default** (the AI body, or a Minecraft body for players with a skin in `skins/`, named after the player), **AstraBot**, **VRoid** (human characters who gesture while they talk) and **Invisible** (only a floating logo). The repo comes with two plain VRoid bodies, and you can add your own (see [Your own VRoid characters](#your-own-vroid-characters)).
- **Playground.** `/playground` lines up the cast, lets them stand, talk or dance in any place or night room, and saves the shot as a video.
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

Open `http://localhost:3000` in your browser for the setup screen. Pick who plays, the roles and the urgency mode, then press **Start game**.

On Windows you can double-click `start-openrouter-low-think.bat` instead. It opens the same browser UI with `--think low`, which saves tokens.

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
- The OpenRouter roster uses OpenRouter's `~provider/family-latest` aliases where they exist (for example `~anthropic/claude-haiku-latest`), so seats move to the newest model in each family without editing anything. It has one tier, `standard`; `--tier full` falls back to it. OpenRouter reports the real cost of every call, so it needs no `prices`.
- A provider block can also hold `"display"` (seat ID → name shown in the browser, e.g. `"mimo": "MiMo V2.6"`) and `"fallback"` (the model a failing seat moves to; `--fallback` still wins).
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
--jailor --mayor --snitch --blackmailer --executioner   turn the extra roles on
--mode fireice              play Fire and Ice
--classic-prompt            switch off the extra advice on weighing claims (Sheriff, Doctor, Jester)
--think-votes               real thinking for the votes only (smarter, slower, slightly dearer)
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
memories.mjs     long-term memory and Day Zero (mafia.mjs needs it)
index.html       browser UI
playground.html  the playground (http://localhost:3000/playground)
vroid.html       turns your VRoid character into a body (http://localhost:3000/vroid)
bodies/          AstraBot, two VRoid bodies and the recorded dance
dance-music.mp3  music for the dance on the setup screen
town3d.js        3D town
robots3d.js      player bodies and how they move
robot4-colours.html   AstraBot's colour tuner (http://localhost:3000/colours)
skins/           optional Minecraft skins per player (see skins/README.txt)
three.min.js     three.js (MIT)
sprites/         one image per player; file name = player name
games/           saved replays (git-ignored)
memory/          AI lessons between games (git-ignored)
```

Custom sprites: drop an image named after the seat ID (`grok.png`, `mistral.png`, `human.png`) in `sprites/`. A missing file becomes a coloured block with initials.

## Your own VRoid characters

Every player can wear a character you made in [VRoid Studio](https://vroid.com/en/studio) (free). No Blender and nothing to install.

1. Make your character in VRoid Studio.
2. Export it: **Export** > **Export as VRM**, and choose **VRM 0.0**. VRM 1.0 files do not work.
3. Start the game and open `http://localhost:3000/vroid`.
4. Drop your `.vrm` on the page. After a few seconds you see your character.
5. Pick who wears it, how tall they are, and whether they wear trousers, a skirt or a long dress.
6. Press **Save to the game**, then refresh the game and set **Bodies** to **VRoid**.

Good to know:

- The page saves `bodies/vroid-<seat>.json`, for example `bodies/vroid-grok.json`. Delete that file to go back to the plain body. If you replace a body, the old one is kept as `bodies/vroid-<seat>.old`.
- The file never leaves your computer.
- Your character keeps its own colours. Cat and rabbit ears move, hats work, and blinking and talking work by themselves.
- Only characters made in VRoid Studio are supported. A `.vrm` from another program probably will not work.
- `.gitignore` keeps your `.vrm` files and `bodies/vroid-*` out of git. If you want to share a character, check its licence first: VRoid Studio writes one into every file you export.

## Seat names
Every seat has three names: the **ID** (lowercase seat name: `chatgpt`; used for `sprites/`, `memory/`, `models.json` and what the AIs see at the table), the **display name** (shown on screen: `ChatGPT-6 Luna`) and the **actual name** (what the model is really called, without the version: `ChatGPT Luna`). The table is in the `SEATS` list near the top of `mafia.mjs`. The AIs get a NAME KEY with all three, and anything you type is mapped back to the ID.

## Credits and licence

Built with [three.js](https://threejs.org) (MIT) and [meshoptimizer](https://github.com/zeux/meshoptimizer) (MIT, inside `vroid.html`). The human bodies were made in [VRoid Studio](https://vroid.com/en/studio). The dance is recorded human motion from the [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), created with funding from NSF EIA-0196217. The idea of AIs playing Mafia against each other comes from Turing Games. Model logos and names are trademarks of their respective owners and are not covered by this project's licence.

Licence: MIT. See `LICENSE`.
