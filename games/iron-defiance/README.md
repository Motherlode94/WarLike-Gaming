# IRON DEFIANCE — GAME.01

Canonical production source: iron-defiance.project.json. This is a Hub backup v1 envelope around a native version 5 workspace payload, not a standalone game or an additional project format. The 3D workspace uses Rapier, Web runtime and CENDRE-01 as active/startup scene. The 2D workspace is empty.

Engine reference: Motherlode94/WarLike-Engine main at 7220978396280db0d4161db14fbf391d0df4e64a (TERR.05 merge). No assets or engine code duplicated. No player or gameplay added to Engine blank project defaults.

The Hub exports this envelope; importing this file into an actual editor session has not yet been verified. GAME.02 must establish the supported import/open/save round trip (including project ID collisions) before claiming editor compatibility. The structural test is not a browser test.

## Production sequence

- GAME.02: native scene management and round-trip.
- GAME.03: CENDRE-01 terrain and level layout.
- GAME.04: existing RTS WarScript integration.
- GAME.05: squads, factions and units.
- GAME.06: tactical HUD.
- GAME.07: AI and objectives.
- GAME.08: save/load.
- GAME.09: main menu/settings.
- GAME.10: playable export.

The current scene is intentionally empty. No playable build is advertised.
