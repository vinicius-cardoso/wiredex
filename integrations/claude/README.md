# Wiredex for Claude Code

Send Claude photos, voice notes or videos of your parts, tools and machines, say how many there are and where
they are kept, and it registers them in Wiredex. Ask what you have, what you could build with
it, or what a project is missing, and it plans the project, reserves its parts and wires it.

It is a Claude Code plugin with two halves: an MCP server (`src/wiredex_mcp`) with tools over
the Wiredex API, and two skills that say how to use them: `register-parts` and
`plan-projects`. No tool deletes a part, a tool or a project. In a draft, Claude can take a line off
the parts list or a net off the wiring.

## Set up

Needs [uv](https://docs.astral.sh/uv/), and ffmpeg for audio and video. From the repository root:

```bash
claude plugin marketplace add ./integrations/claude
claude plugin install wiredex@wiredex
uv run --project integrations/claude wiredex-mcp-login
```

The login asks for your Wiredex email and password in your terminal, so Claude never sees
them. It keeps only a session token, in `~/.config/wiredex/mcp-tokens.json`, readable by you
alone. It lasts 30 days from the last use and 90 at most; run the command again after that.
The app's Devices page lists it as *Claude Code plugin* and can revoke it.

## Use

Start a new Claude session and say, for example:

- *Register these: ~/Pictures/parts/\*.jpg. They are all in drawer 3.*
- *Cadastra o que eu mostro neste vídeo: ~/Videos/caixa-azul.mp4*
- *What can I build this weekend without buying anything?*
- *I want to water my plants automatically. What do I have, and what is missing?*
- *Create that project and reserve the parts.* Later: *I built it.*

## What goes where

- Speech is transcribed on your machine with Whisper. The first time downloads the model,
  about 1.6 GB. `WIREDEX_WHISPER_MODEL=small` picks a smaller, less exact one.
- Claude sees the photos, the video stills and the transcript, as with anything in a session.
- Wiredex gets the photos, resized and without metadata such as the GPS position.

## Develop

```bash
cd integrations/claude
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest
```

`WIREDEX_URL=http://localhost:9000` points the login and the server at the local API. Raise
the version in `.claude-plugin/plugin.json` with a change, or installed copies keep the old one.
Install it with `claude plugin update wiredex@wiredex`.
