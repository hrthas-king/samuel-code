# Samuel Code

Personal multi-agent coding workspace and control plane (Samuel Code Web, Desktop, CLI, and Mobile), derived from the MIT-licensed T3 Code source code and rebranded for private personal use.

## Quick Start

Install dependencies:

```sh
pnpm install
```

Run in development (server + web):

```sh
./node_modules/.bin/vp run dev
```

Run desktop Electron app in development:

```sh
./node_modules/.bin/vp run dev:desktop
```

## Build & Checks

- Build all apps: `./node_modules/.bin/vp run build`
- Typecheck: `./node_modules/.bin/vp run typecheck`
- Lint: `./node_modules/.bin/vp lint`
- Unit tests: `./node_modules/.bin/vp test run`

## State & Configuration

- Default state directory: `~/.samuel` (override with `SAMUEL_HOME`)
- Project configuration file: `samuel.json`
- CLI command: `samuel`

## License

Base source code is licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 T3 Tools Inc.`).
