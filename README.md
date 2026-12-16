# Tıpatıp

[Türkçe](README.tr.md)

A block puzzle game in Turkish. Place the pieces, fill rows and columns, and move through 112 themes, from Göbeklitepe and Galata to Turkish crafts and desserts. It runs in the browser and as an Android app, and works offline except for online rooms.

![Tıpatıp](docs/screenshot.png)

## Features

- Single player with no internet, and a daily puzzle that is the same for everyone
- Online rooms for 2 to 4 players: as a team on one board, or as rivals on separate boards or on the same board
- Several board shapes, three levels, a joker, undo and piece rotation
- A short tutorial, and a score card to share
- The game rules in `src/core/` are pure and deterministic, so the server and the tests use the same code as the game

## Run

Node.js 24 or newer:

```sh
npm install
npm run dev        # the game at http://localhost:5173
npm run oda        # in a second terminal: the room server for online play, on port 8787
npm test
```

## Your own online server

Online rooms run on Cloudflare Workers with Durable Objects. Deploy the room server from `server/` to your own Cloudflare account:

```sh
npx wrangler deploy --var SITE:https://your-game-address
```

Then build the game with your server's address:

```sh
cp .env.example .env.production   # set VITE_ODA_URL to your server's address
npm run build
```

Without `VITE_ODA_URL`, the build works without the online mode.

## Android

```sh
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

You need JDK 21 and the Android SDK.

## Project layout

| Folder | Contents |
|---|---|
| `src/core/` | Game rules: board, pieces, scoring, dealing |
| `src/net/` | Online protocol and room rules |
| `src/render/` | Canvas drawing and the 112 themes |
| `src/ui/` | Screens, dragging, sharing, storage |
| `server/` | Cloudflare Worker that hosts the rooms |
| `tools/` | Scripts that prepare the theme images |
| `tests/` | Unit tests, a balance check (`npm run denge`) and a live room test |

## Origin

Tıpatıp was made in December 2026 by Salih Arslan, together with the AI coding assistants Claude and Antigravity. Each feature was built by one and reviewed by the other.

## License

The code is under the [MIT License](LICENSE). The theme images were generated with AI; see [ASSETS.md](ASSETS.md).
