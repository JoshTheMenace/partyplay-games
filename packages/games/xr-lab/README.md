# XR Lab

Development fixture for [party-xr](../../party-xr/README.md), registered only in QA builds (`npm run build:isolated -- <run> --3d`). It is the smallest complete AR game on the foundation: one headset seat pops balloons on a small stage by pointing and pinching, phones blow up more, whoever joined as the glasses wears them for the one turn, the TV mirrors the wearer. Read `src/scene.tsx` for the one-component, two-role pattern, `src/server.ts` for seats, turns and the pose in the public view. It is not a game to ship.
