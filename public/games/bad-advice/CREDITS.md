# Bad Advice: credits

Everything in Bad Advice was made for this game and ships as code, so this folder holds no model, texture, font or audio
files.

- **The workshop, the machine, the contraptions, the wearer, the computer advisers and the cards** are built in code from
  three.js primitives (`packages/games/bad-advice/src/render/`). The brick wall, floorboards, posters, speech bubbles,
  flags and cards are drawn on 2D canvases at run time.
- **Sound effects** are synthesised at run time from oscillators and filtered noise
  (`packages/games/bad-advice/src/audio.ts`). There is no music.
- Lettering uses the platform's own fonts (Lilita One and Nunito, already shipped by the shell).

No third-party art, models, sounds or music were downloaded or copied.
