<div align="center">

**English** · [Português (Brasil)](README.pt-BR.md)

# ⌁ Wiredex

**A home for every part and every project on your workbench.**

Inventory, bills of materials, wiring, pinouts, datasheets and firmware versions
for a personal hardware lab, all in one place.

[![Status](https://img.shields.io/badge/status-stable-brightgreen)](#roadmap)
[![Release](https://img.shields.io/github/v/release/vinicius-cardoso/wiredex?include_prereleases&sort=semver&label=release)](https://github.com/vinicius-cardoso/wiredex/releases)
[![License: GPL v3](https://img.shields.io/badge/license-GPLv3-blue.svg)](LICENSE)
[![Conventional Commits](https://img.shields.io/badge/commits-conventional-fe5196.svg)](https://www.conventionalcommits.org)
<br/>
![Python](https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00?logo=sqlalchemy&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)

[wiredex.vinilabs.cc](https://wiredex.vinilabs.cc) · [Architecture](docs/architecture.md) · [Decisions](docs/adr/README.md) · [Self-hosting](docs/self-hosting.md) · [Roadmap](#roadmap)

</div>

---

## Contents

- [Why](#why)
- [Features](#features)
- [Roadmap](#roadmap)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Quality gates](#quality-gates)
- [Versioning and releases](#versioning-and-releases)
- [Deployment](#deployment)
- [Security](#security)
- [Access and demo accounts](#access-and-demo-accounts)
- [Conventions](#conventions)
- [License](#license)

## Why

I have boxes full of components and a trail of projects built from them. Without
one place to track it all, the same questions keep coming back:

- *Do I still have a BME280, and which drawer is it in?*
- *Which pin did I wire SDA to on the weather station, v1 or v2?*
- *Which firmware version is running on the greenhouse ESP32 right now?*
- *If I build this again, what am I missing?*

Spreadsheets, photos of breadboards and a folder of PDFs answer some of that,
badly. Wiredex answers all of it from one searchable, structured source.

## Features

| Area | What it does |
| --- | --- |
| 🧩 **Parts catalog** | Part definitions with manufacturer, MPN, package and typed attributes per category (resistance, tolerance, flash, I²C address…). Engineering notation (`4k7`, `100n`) is normalized to SI units, so parametric search works. A category says whether its parts are **electronic or mechanical**: bolts and inserts have no pinout, are never wired, and filter apart from resistors. |
| 📦 **Inventory** | Nested locations (room → cabinet → drawer → bin) with human-readable **short codes** (`WX-L-0007`) you can search for. Stock is kept in an append-only **ledger** of receive, move, reserve, consume and return movements, with on-hand, reserved and available always correct. Boards that matter individually are tracked as **units**. A part or a whole category can set a **minimum stock**, and the **reorder list** shows what fell below it. |
| 🧰 **Tools, supplies & machines** | Three tabs apart from the parts, for what you work with rather than build with. A tool and a machine are never reserved or consumed; a **supply** (solder, glue, tape) is used up and restocked. Each has its place, photos and manuals, and says whether it is **yours or at the company**. |
| 🛠️ **Projects & revisions** | Projects evolve through revisions (breadboard → perfboard → PCB). Each revision has its own BOM, wiring and firmware line. Moving a revision to *Reserved* reserves stock, *Built* consumes it, and *Dismantled* returns it. |
| 🧾 **Bill of materials** | Designators (`R1–R4`), quantities, notes and a live shortage report against available stock. |
| 🔌 **Pinouts** | Structured pin tables per part: number, label, type, alternate functions (`ADC1_CH6`, `SDA`) and voltage level. |
| 🧵 **Wiring (netlist)** | Nets connect real pins (`U1.GPIO21 ↔ U2.SDA`) with wire colors. Validation catches unknown pins, pins used twice, 5 V on 3.3 V pins and more. Everything is queryable ("what's on GPIO4?"). Each revision's nets are also **drawn as a diagram**: every part with its wired pins, every net a wire in its color. |
| 💾 **Firmware** | Versioned source snapshots (single `.ino` or multi-file) with a changelog and a diff between versions. A version reads like a folder: a list of its files, each opened on a click with syntax highlighting and one-click copy. A **flash log** records which version is on which physical board, and an ESP board can be **flashed from the browser** over USB (Chrome or Edge), which logs it once the write is verified. A released version keeps its **builds**, made by one command from its own source, so flashing is choosing a board and connecting. A firmware can link to its **git repository** and each version to the **commit** it was cut from. |
| 📄 **Datasheets & files** | PDFs, images and pinout diagrams attached to parts and projects. Storage is content-addressed, so the same datasheet is stored once. |
| 🏠 **Dashboard & palette** | The page the app opens on counts what the bench holds (parts, boards, tools, supplies, machines, projects, firmware, locations), says how many supplies ran out, and shows the parts tied up in builds, the drafts short of parts and the newest changes. `Ctrl K` opens a palette that finds any part, unit, project, firmware, category or location as you type, and runs commands. |
| 🕘 **History & trash** | Every change is kept with who made it, when, and the values before and after. Each page has a timeline, the workspace has an activity feed, and an earlier version can be restored as a new change. Deleted parts, units, projects and firmware go to a trash and come back whole. |
| 🧭 **Guided tour** | A look-around points at each part of the app, then a short list of first things to do ticks itself as the bench fills. Each module's page has a short tour of its own. Offered once on the dashboard, and always in the account menu and the palette. |
| 🔐 **Private by default** | Login only, no public sign-up. Guests get an **isolated demo workspace** with sample data, reset nightly. An owner shares one from the account menu, for 1 to 90 days, and passes the login on. |
| 🌗 **Themes** | Light, dark and **system** theme, chosen per user. |
| 🌎 **Languages** | English and Português (Brasil). |
| ⚙️ **Workspace settings** | One page for the workspace's choices, kept on the server: what a minimum stock is compared against and its default, the **prefix of short codes**, how **dates and numbers** are written, and how long the **trash** keeps things before a nightly sweep deletes them. |
| 🏷️ **Version on screen** | The footer shows the running version and commit (`Wiredex v0.4.2 · a1b2c3d`) and warns when a stale tab is out of date. |
| 📸 **Claude plugin** | Send Claude photos, a voice note or a video of your parts and it registers them, with their stock, location and photo. Ask what you could build with what you have, and it plans the project, wires it and reserves its parts. See [integrations/claude](integrations/claude/README.md). |
| 📱 **Mobile (planned)** | React Native app sharing the API client, translations and design tokens, with QR scanning of bins and boards. |

## Roadmap

Each phase ships as a **minor release** and has a matching
[GitHub Milestone](https://github.com/vinicius-cardoso/wiredex/milestones).
`1.0.0` is the first release I'd trust with my whole inventory.

### ✅ Groundwork

- [x] Repository, license (GPL-3.0) and editor config
- [x] Product interview and domain decisions ([ADRs 0002–0007](docs/adr/README.md))
- [x] Architecture proposal ([docs/architecture.md](docs/architecture.md))
- [x] Versioning strategy ([ADR 0012](docs/adr/0012-versioning-and-releases.md))
- [x] Theme picker with ten font and palette directions ([docs/design/theme-picker.html](docs/design/theme-picker.html))
- [x] System design pass: all 12 ADRs accepted
- [x] Visual identity: fonts and palette ([docs/design/visual-identity.md](docs/design/visual-identity.md))
- [x] Logo and favicon: the chip from the app header ([apps/web/public/favicon.svg](apps/web/public/favicon.svg))

### `v0.1.0` · Foundations

- [x] Monorepo scaffold: `apps/api` (uv), `apps/web` (Vite), pnpm workspaces
- [x] Docker Compose Postgres for local development (API and web run on the host with hot reload)
- [x] CI quality gates (lint, types, architecture, unit, integration, e2e, security)
- [x] release-please: changelog, tags, GitHub Releases
- [x] `GET /api/health`, `GET /api/version` and the version badge in the footer
- [x] App shell: layout, routing, light / dark / system theme, EN / PT-BR
- [x] Production deploy on `wiredex.vinilabs.cc` (Caddy + GHCR + Compose)
- [x] Nightly off-box backups, with one restore drill done

### `v0.2.0` · Access

- [x] Users, workspaces and memberships
- [x] Login and logout with opaque sessions (cookie for web, bearer for mobile)
- [x] Argon2id hashing and login rate limiting
- [x] Postgres Row-Level Security per workspace
- [x] CLI: `wiredex users create`, `wiredex demo invite --expires 7d`
- [x] Demo workspace and its nightly reset (sample data grows as each module lands)
- [x] Sessions page (list and revoke devices)

### `v0.3.0` · Catalog

- [x] Category tree with attribute schemas
- [x] Part definitions with typed, validated attributes
- [x] Engineering-notation parsing and SI normalization
- [x] Structured pinouts (pin table editor, CSV paste)
- [x] Attachments: datasheets, images, pinout diagrams
- [x] Parametric search and filters

### `v0.4.0` · Inventory

- [x] Location tree with human-readable short codes
- [x] Stock lots and the movement ledger (receive, adjust, move)
- [x] Balances projection and `wiredex stock rebuild`
- [x] Tracked units (label, serial or MAC)
- [x] Keyboard-first quick-add and duplicate-part
- [x] CSV import with validated preview

### `v0.5.0` · Projects & BOM

- [x] Projects with description, tags and photos
- [x] Revisions, including forking from an existing revision
- [x] BOM editor with designators and a shortage report
- [x] Build lifecycle: reserve, cancel, build, dismantle, each with its ledger effect

### `v0.6.0` · Wiring

- [x] Netlist editor on top of real pinouts
- [x] Validation rules (unknown pin, pin reuse, voltage mismatch, input-only driven)
- [x] Pin usage view per part ("what's on GPIO4?")

### `v0.7.0` · Firmware

- [x] Firmware per board target, linked to revisions
- [x] Versions with source files, changelog and immutability after release
- [x] Syntax-highlighted viewer, copy per file, diff between versions
- [x] Flash log per unit, with the current version shown on the unit page

### `v0.8.0` · Everyday use

- [x] Dashboard: parts tied up in builds, recent activity, shortages
- [x] Command palette (`Ctrl K`) and global search
- [x] History for everything: every change with who, when and before/after, a timeline on
      each page, a workspace activity feed, and restoring a past version (a restore is
      itself a new change, so nothing is lost). Data created before this release starts its
      history here
- [x] Soft delete with a trash view

### `v1.0.0` · MVP

- [x] All of the above in daily use with my real inventory
- [x] Documentation for self-hosting ([docs/self-hosting.md](docs/self-hosting.md))

### Later

- [ ] 📱 React Native (Expo) app with QR scanning
- [ ] 📷 Parse part labels from a phone photo
- [ ] 🔎 Auto-fill part data from an MPN (LCSC / Octopart / Nexar)
- [ ] 🛒 Supplier links, unit prices and BOM cost *(manual fields first)*
- [x] 🔔 Minimum stock and reorder list
- [x] 🧷 Rendered wiring diagram from the netlist
- [x] ⚡ Flash firmware from the browser (WebSerial / esptool-js)
- [x] 🔗 Link firmware to a git repository and commit
- [ ] 🔑 TOTP second factor and passkeys
- [ ] 📥 KiCad BOM import

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| API | **FastAPI** · Python 3.14 | Typed, async, OpenAPI for free |
| ORM & migrations | **SQLAlchemy 2.0** (async, asyncpg) · **Alembic** | Mature, and imperative mapping keeps the domain free of ORM |
| Validation | **Pydantic v2** at the edges only | Request and response schemas, settings |
| Database | **PostgreSQL 18** | JSONB + GIN for attributes, `pg_trgm` + full-text search, Row-Level Security |
| Python tooling | **uv**, **ruff**, **mypy --strict**, **import-linter** | Fast, strict, enforces the architecture |
| Web | **React 19** · **TypeScript** (strict) · **Vite** | |
| Routing & data | **TanStack Router** · **TanStack Query** | Type-safe routes, server-state cache |
| API client | **openapi-typescript** + **openapi-fetch** | Generated from the backend and shared with mobile |
| UI | **Tailwind CSS v4** + owned components on **Radix** primitives | Accessible, themeable through CSS variables |
| Forms | **React Hook Form** + **Zod** | |
| i18n | **react-i18next** | EN / PT-BR, shared with mobile |
| Code viewer | **Lezer** (CodeMirror 6's parsers) + **jsdiff** | Firmware highlighting and diffs in the browser. No editor view: it injects inline styles, which the CSP's `style-src 'self'` refuses |
| Flashing | **esptool-js** over **Web Serial** · **arduino-cli** | Writes an ESP board from the browser, in a lazy chunk, from a build stored with the version or files from the computer. `wiredex firmware build` compiles a version on your computer and stores the result; the server compiles nothing |
| Web tooling | **pnpm** workspaces, **Biome** | One fast linter and formatter |
| Tests | **pytest**, **Hypothesis**, **testcontainers**, **schemathesis**, **Vitest**, **Testing Library**, **MSW**, **Playwright** | See [testing strategy](docs/architecture.md#8-testing-strategy) |
| Delivery | **GitHub Actions**, **GHCR**, **release-please**, **Docker Compose**, **Caddy** | |
| Mobile *(later)* | **Expo** + React Native | Reuses the client, i18n and tokens |

<details>
<summary><b>What changed from the original stack, and why</b></summary>

The stack you asked for (FastAPI, React, React Native later, PostgreSQL,
SQLAlchemy) is kept. Additions:

- **TypeScript + TanStack Query/Router.** Types end to end, with the API client
  generated from OpenAPI, so web and mobile never drift from the backend.
- **Async SQLAlchemy with one uvicorn worker.** This handles the load well on
  a host with under 1 GB of RAM, where several sync workers would not fit.
- **Postgres does search, jobs and isolation.** Full-text, `pg_trgm`, RLS, and
  `SKIP LOCKED` queues if ever needed. No Elasticsearch, Redis or Celery.
- **Opaque sessions instead of JWT.** Simpler and revocable, and works for both
  cookies (web) and bearer tokens (mobile).
- **uv, ruff and Biome.** One fast tool per ecosystem for installing, linting
  and formatting.

</details>

## Architecture

A **modular monolith**: one FastAPI process with one module per bounded
context. Each module is layered as **ports and adapters**, and the boundaries
are enforced in CI.

```mermaid
flowchart TB
  subgraph api["FastAPI process"]
    direction TB
    ID[identity]
    CAT[catalog]
    INV[inventory]
    PRJ[projects]
    FW[firmware]
    WS[workshop]
    FIL[files]
    subgraph across["across modules · v0.8"]
      TR[trash]
      HIS[history]
      SR[search]
    end
  end
  PRJ -->|reserve · consume · return| INV
  PRJ -->|pinouts| CAT
  INV --> CAT
  FW -->|flashed on unit| INV
  FW -->|runs on revision| PRJ
  WS --> INV
  CAT --> FIL
  across --> CAT & INV & PRJ & FW
  api --> DB[(PostgreSQL · RLS per workspace · history triggers)]
```

Inside each module, dependencies point inward:

```
api (FastAPI routers)  ─┐
                        ├─►  application (use cases, ports)  ─►  domain (pure Python)
infrastructure (SQL)   ─┘
```

Patterns in use: Repository, Unit of Work, light CQRS (command and query
handlers), Value Objects and first-class collections, State (revision
lifecycle), Strategy (attribute validators, netlist rules), Specification
(parametric search), domain events and module facades. Object calisthenics is
applied strictly in the domain layer and deliberately *not* in DTOs, ORM
mappings or React components.

➡️ Full write-up with diagrams: **[docs/architecture.md](docs/architecture.md)**
➡️ Every decision and its trade-offs: **[docs/adr/](docs/adr/README.md)**

### Stock lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Reserved: reserve (RESERVE per BOM line)
  Reserved --> Draft: cancel (RELEASE)
  Reserved --> Built: build (CONSUME)
  Built --> Dismantled: dismantle (RETURN)
  Dismantled --> [*]
```

## Repository layout

> Planned. The scaffold lands in `v0.1.0`.

```
wiredex/
├── apps/
│   ├── api/                  # FastAPI · uv project
│   │   ├── src/wiredex/
│   │   │   ├── shared_kernel/
│   │   │   ├── identity/     # each module: domain/ application/ infrastructure/ api/
│   │   │   ├── catalog/
│   │   │   ├── inventory/
│   │   │   ├── projects/
│   │   │   ├── workshop/     # tools, supplies and machines, which are not parts
│   │   │   ├── firmware/
│   │   │   ├── files/
│   │   │   ├── trash/        # the trash across catalog, inventory, projects and firmware
│   │   │   ├── history/      # reads the changes the database's triggers record
│   │   │   ├── search/       # the command palette's search across modules
│   │   │   ├── preferences/  # a workspace's settings
│   │   │   ├── shared_kernel/  # ports for time, ids and transactions
│   │   │   ├── migrations/   # Alembic, shipped inside the package
│   │   │   └── bootstrap/    # composition root, settings, app factory, CLI
│   │   └── tests/            # unit tests by module, integration/
│   ├── web/                  # React + Vite
│   └── mobile/               # Expo (later)
├── packages/
│   ├── api-client/           # generated from OpenAPI
│   └── i18n/                 # EN / PT-BR catalogs
├── e2e/                      # Playwright
├── deploy/                   # compose.prod.yml, Caddy snippet, backup scripts
├── docs/
│   ├── architecture.md
│   ├── self-hosting.md
│   ├── adr/
│   └── design/
└── .github/workflows/
```

## Getting started

**Requirements:** [uv](https://docs.astral.sh/uv/), Node 24 and Docker. You don't
need a global pnpm: `make` uses the version pinned in `package.json` through `npx`.

```bash
git clone git@github.com:vinicius-cardoso/wiredex.git
cd wiredex
make install      # uv sync + pnpm install
make db           # Postgres 18 in Docker on 127.0.0.1:5442
make migrate      # apply the database migrations
make hooks        # pre-commit and commit-msg hooks
make check        # lint, types and tests, same as CI
```

To run the app, start `make api` and `make web` in two terminals and open
<http://localhost:5173>. Defaults match `compose.yaml`, so `.env` is optional; copy
`.env.example` to `.env` to change them. Run `make` with no target to list everything.

| Command | What it does | Status |
| --- | --- | --- |
| `make install` | Install Python and Node dependencies | ✅ |
| `make hooks` | Install the pre-commit (ruff, Biome, gitleaks) and commit-msg hooks | ✅ |
| `make lint` / `make format` | Check or fix lint and formatting | ✅ |
| `make typecheck` | mypy `--strict` for the API, `tsc` for every TypeScript package | ✅ |
| `make test` | API and web unit tests (fast, no database) | ✅ |
| `make coverage` | Every API test, unit and integration, with the 90 % coverage floor (needs Docker) | ✅ |
| `make check` | Lint, types, architecture and tests, same as CI | ✅ |
| `make architecture` | Module and layer boundaries (import-linter) | ✅ |
| `make db` / `make db-down` | Start (and wait for) or stop the local Postgres | ✅ |
| `make psql` | psql shell on the local database | ✅ |
| `make api` | API with hot reload on `:9000`, docs at `/api/docs`; `/api/health/ready` checks the database | ✅ |
| `make web` | Web app with hot reload on `:5173`, proxying `/api` to `:9000` | ✅ |
| `make test-integration` | API tests against a throwaway Postgres (testcontainers, needs Docker) | ✅ |
| `make e2e` | Playwright journeys on the real API, database and production web build | ✅ |
| `make client` | Regenerate `packages/api-client` from OpenAPI | ✅ |
| `make restore-drill` | Restore the newest production backup into a throwaway Postgres, from this machine | ✅ |
| `make migrate` | Apply the migrations to the local Postgres (`wiredex db upgrade`) | ✅ |
| `make migration m="add units"` | Autogenerate the next migration (`0002_add_units.py`, …) from the models | ✅ |

### Building a firmware's binaries

The server compiles nothing. One command, run on your own computer, compiles a released
version from the source Wiredex holds and stores the `.bin` files with it, so *Flash from the
browser* needs no file chosen. It needs `make install` done and
[`arduino-cli`](https://arduino.github.io/arduino-cli/) with the board's core installed:

```sh
cd apps/api
uv run wiredex firmware build "Weather station" 1.2.0 \
  --url https://wiredex.example.com --email you@example.com
```

It asks for your password and logs out when it is done. Against the local stack, use
`--url http://localhost:9000`. `WIREDEX_URL` and `WIREDEX_EMAIL` stand in for the two
options, `--password-stdin` reads the password from a script, and `--arduino-cli` names
another binary. It builds Arduino firmware only;
[docs/self-hosting.md](docs/self-hosting.md) has the rest.

## Quality gates

Every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml), and
`main` only accepts it when every gate is green:

| Gate | Tools | Fails when | Status |
| --- | --- | --- | --- |
| Lint & format | ruff, Biome | Any violation | ✅ |
| Types | mypy `--strict` (app and tests), `tsc --noEmit` in every package | Any error | ✅ |
| Architecture | import-linter | Domain imports a framework, a layer imports upward, or a module imports `bootstrap` | ✅ |
| API unit | pytest | Any failure | ✅ |
| API integration | pytest + testcontainers Postgres | Failure against a real database, or coverage of all API tests together < 90 % | ✅ |
| Web unit | Vitest + Testing Library + MSW | Failure, or coverage < 85 % statements | ✅ |
| Contract | `make client` | The committed API client differs from the API | ✅ |
| E2E | Playwright, desktop and mobile | A journey fails on the real API, database and production build (report attached) | ✅ |
| Security | gitleaks, OSV-Scanner | A secret anywhere in history, or a known vulnerability in `uv.lock` / `pnpm-lock.yaml` | ✅ |
| Commits | `git log` check + `commit-msg` hook | A commit isn't a Conventional Commit | ✅ |
| Migrations | Alembic round trip (up, down, up) + `alembic check` | A migration can't be reversed, or models and migrations disagree | ✅ |
| Property tests | Hypothesis | A domain invariant breaks (e.g. stock ledger) | ✅ |
| API fuzzing | schemathesis | An endpoint breaks its own schema | planned |
| Image scan | Trivy | A known vulnerability in the API image | `v0.1.0`, with the deploy |

Dependabot opens one grouped PR a week per ecosystem (Actions, uv, npm, Compose
images), and those PRs go through the same gates.

After a release: image build → deploy → migrations → health check → Playwright
smoke test → **automatic rollback** if anything fails.

## Versioning and releases

- **[SemVer](https://semver.org).** `0.x` until the MVP. Each roadmap phase is a minor version (set with a `Release-As: 0.N.0` commit footer); in between, features and fixes ship as patch releases (0.1.1, 0.1.2 …).
- **[Conventional Commits](https://www.conventionalcommits.org).** Commit types drive version bumps and changelog sections.
- **[release-please](https://github.com/googleapis/release-please).** It keeps a release PR open on `main`. Merging it
  tags `vX.Y.Z`, updates `CHANGELOG.md` (created by the first release) and publishes a
  [GitHub Release](https://github.com/vinicius-cardoso/wiredex/releases).
- **Deploys follow releases**, not every push. Images are tagged `vX.Y.Z` and `sha-<short>`.
- **[Milestones](https://github.com/vinicius-cardoso/wiredex/milestones)** track the planned work for each version.
- **The version is always visible.** The app footer shows `Wiredex vX.Y.Z · <commit>`,
  and `GET /api/version` returns `{ version, commit, built_at }`.
- **Where the version lives:** release-please writes it to
  `.release-please-manifest.json`, `apps/api/src/wiredex/__init__.py` (the API
  reads it from there, so `uv.lock` never goes stale) and `apps/web/package.json`.
  Never edit these by hand.

<details>
<summary><b>One-time setup: the release token</b></summary>

release-please needs a token that can start CI, because the required checks must
run on the release PR and PRs opened with `GITHUB_TOKEN` don't trigger workflows.

1. GitHub → **Settings → Developer settings → Fine-grained tokens → Generate new token**
2. **Repository access:** only `vinicius-cardoso/wiredex`
3. **Permissions:** *Contents* read and write, *Pull requests* read and write
4. Save it as a repository secret, without it ever touching the shell history:

   ```bash
   gh secret set RELEASE_TOKEN --repo vinicius-cardoso/wiredex
   ```

Renew it before it expires. The Release workflow fails loudly when it has.

</details>

## Deployment

The runbook is in [`deploy/README.md`](deploy/README.md): what runs where, how to
roll back, and how each failure is handled. To run a copy of your own, start with
[`docs/self-hosting.md`](docs/self-hosting.md).

Wiredex runs next to [vinilabs.cc](https://vinilabs.cc) on a small OCI VM
(2 cores, under 1 GB of RAM):

- **Caddy** terminates TLS for `wiredex.vinilabs.cc`, serves the static SPA and
  proxies `/api/*` to the API container.
- **Docker Compose** runs `api` (one uvicorn worker) and `db` (Postgres tuned small).
- **Nothing is built on the server.** GitHub Actions builds, and the server pulls the image.
- **systemd timers** run the nightly demo reset, the trash and file prunes, and the backups.
- **Backups:** nightly `pg_dump` with restic, encrypted, to OCI Object Storage with 7/4/6 retention, and a restore drill (`make restore-drill`) that runs off the server.

Details and the memory budget are in [ADR 0009](docs/adr/0009-single-host-deployment.md).

## Security

- No public sign-up. Accounts are created from the CLI.
- Argon2id password hashing, and login rate limiting per IP and per account.
- Session tokens are opaque and random, stored only as SHA-256 hashes, and can be revoked.
- Changing a password asks for the current one again, limits wrong tries, and logs every other device out.
- Web cookies are `__Host-`, `HttpOnly`, `Secure` and `SameSite=Lax`, with a CSRF header on unsafe methods.
- Workspace isolation is enforced twice: in repositories and with **Postgres Row-Level Security**.
- Strict security headers (CSP, HSTS, `nosniff`, `frame-ancestors 'none'`).
- Uploads are checked by content type, capped in size, and served only to authenticated users.
- Secrets live in environment variables and GitHub Environments, never in the repo. gitleaks runs in CI and pre-commit.

## Access and demo accounts

Wiredex is private. To let someone try it:

```bash
wiredex demo invite --email friend@example.com --expires 7d
```

This prints a one-time password for a guest account that works for 7 days
(`--expires 12h`, `2w`, up to `90d`). The guest gets a **demo workspace of their
own**: full access there, and no way to see the real inventory or other guests'
benches. A nightly `wiredex demo reset` removes guests whose access ended, with
their benches; from v0.3 it also restores each bench's sample projects, parts and
firmware. The commands to run on the host are in
[deploy/README.md](deploy/README.md#accounts).

## Conventions

- **Clean Code and SOLID** throughout. **Object calisthenics** in the domain
  layer ([scope and rules](docs/architecture.md#6-object-calisthenics-where-it-applies-and-where-it-doesnt)).
- **Conventional Commits**: small, focused commits, one concern each.
- **ADRs** for every decision that is costly to reverse ([template](docs/adr/template.md)).
- **Trunk-based**: short-lived branches, PRs into `main`, linear history.
- **Tests first** where the logic lives: domain and application.

## License

[GNU General Public License v3.0](LICENSE) © Vinícius Cardoso
