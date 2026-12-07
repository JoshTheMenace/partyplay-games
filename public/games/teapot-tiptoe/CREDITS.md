# Teapot Tiptoe: credits

Everything in this game was made for it. Nothing was downloaded.

- `cover.png`: the catalogue cover. Drawn by the game itself from its own code-built scene (`packages/games/teapot-tiptoe/dev/cover.tsx`: a real room played to a moment of the hunt, seen from a camera no screen of the game has) and saved by `packages/games/teapot-tiptoe/tools/cover.mjs`. PartyPlay, 2026.
- The three houses, their furniture, the twenty props, the mice, the dust bunny and the giant are geometry built in code at run time (`src/build.ts`, `src/giant.ts`). There are no model or texture files.
- Every sound and the music bed are synthesised at run time from oscillators and filtered noise (`src/audio.ts`). There are no audio files.
- The lobby and results picture is an inline SVG drawn for this game (`src/art.tsx`).
- Type is the platform's own (Lilita One and Nunito, shipped with the shell).
