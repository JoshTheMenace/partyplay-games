# Tiny Town Tantrum assets

The catalog and lobby use `cover.webp` from the [XR artwork](../XR-ART.md) collection.

- `models/town.glb`: the whole toy box (vehicles, buildings, the island, the Tickle Ray, the giant's gloves, head and
  body, townsfolk, clouds, batteries and parachutes), modelled procedurally in Blender 5.2.4 by
  `packages/games/tiny-town-tantrum/tools/build-assets.py`. Rebuild with:
  `blender --background --python packages/games/tiny-town-tantrum/tools/build-assets.py -- public/games/tiny-town-tantrum/models/town.glb`
- The street map, sky and comic words are drawn on canvases at run time (`src/render/ground.ts`, `src/render/fx.ts`).
- Sounds are synthesized at run time from the recipes in `src/audio.ts`. The TV plays the adaptive score from `src/music.ts`.
