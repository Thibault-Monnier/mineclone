# Agent instructions

## Project

MineClone is a browser-based voxel sandbox built with TypeScript, Vite, WebGL2, and IndexedDB. `src/main.ts` starts the game; `src/Game.ts` coordinates input, simulation, rendering, UI, and save/load flows.

## Code map

- `src/engine/`, `src/entities/`: gameplay simulation, players, entities, and block interactions.
- `src/world/`, `src/registry/`: chunks, deterministic world generation, lighting, and block/item/biome/recipe definitions.
- `src/render/`, `src/textures/`: WebGL rendering, meshes, shaders, and texture atlas.
- `src/worker/`, `src/storage/`: asynchronous chunk generation and IndexedDB persistence.
- `src/ui/`, `src/styles/`, `src/audio/`: menus/HUD, styling, and sound.
- `tests/`: Vitest unit and deterministic performance tests.

## Development rules

- Follow the surrounding TypeScript style and existing module boundaries; avoid adding dependencies unless the task requires them.
- Add or update tests for behavior changes. Keep world generation deterministic for a given seed; update golden values only when an intentional output change is reviewed.
- Preserve existing save compatibility when changing serialized world or player data. Make worker and storage failures observable; do not convert failures into successful saves or empty world results.
- Do not edit generated `dist/` output or installed `node_modules/` contents.
- Keep this file current when project structure, conventions, or commands change. Treat it as stable agent guidance, not a feature log or source of unverified status claims.

## Verification

- `npm test` runs the full Vitest suite, including the performance benchmark.
- `npm test -- tests/<file>.test.ts` runs a focused test file.
- `npm run typecheck` runs the TypeScript check.
- `npm run build` typechecks and creates the Vite production build.
- `npm run dev` starts the browser development server; use browser verification when a change depends on DOM, WebGL, worker, or IndexedDB behavior.

Run the narrowest relevant tests first, then broaden verification when the change affects shared behavior or integration paths.

## Shared-worktree and Git workflow

- Multiple agents may work in the same tree. Check `git status --short` before editing and committing; preserve unrelated and concurrent work, and coordinate before changing the same files.
- Always commit your focused changes once verification passes instead of leaving finished work uncommitted.
- Stage only the paths or hunks changed for the task, review `git diff --cached`, and make focused commits. Never blanket-stage or include another contributor's unreviewed changes unless the user explicitly asks to commit everything.
- Include the Junie co-author trailer when making a commit.
