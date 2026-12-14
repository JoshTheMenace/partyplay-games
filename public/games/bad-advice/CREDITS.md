# Bad Advice: credits

The catalog and lobby use `cover.webp` from the [XR artwork](../XR-ART.md) collection.

- **The workshop, the machine, the contraptions, the wearer, the computer advisers and the cards** are built in code from
  three.js primitives (`packages/games/bad-advice/src/render/`). The brick wall, floorboards, posters, speech bubbles,
  flags and cards are drawn on 2D canvases at run time.
- **Sound effects** are synthesised at run time from oscillators and filtered noise
  (`packages/games/bad-advice/src/audio.ts`). The TV plays the adaptive score from `src/music.ts`.
- Lettering uses the platform's own fonts (Lilita One and Nunito, already shipped by the shell).
