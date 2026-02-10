Original prompt: do you think you could make some scénario more interessting / comlex And  more realism ?

## Completed
- Upgraded `spring` scenario with nonlinear stiffness (`cubicK`), Coulomb friction, sinusoidal drive force, and energy tracking.
- Upgraded `projectile` scenario with wind-relative drag, Magnus lift (spin), rolling friction, moving obstacle mode, and richer telemetry (max height, flight time, bounces, kinetic energy).
- Upgraded `bridge` scenario with brace springs, moving distributed load, and dynamic load point visualization/data.
- Added a new Mechanics scenario: `Rigid Bridge + Vehicle Load` with rigid-deck dynamics, spring-damper supports, tunable car mass/suspension, auto-drive, and draggable vehicle position.
- Fixed impulse direction in shared collision solver (`resolveElasticCollision`) to better handle approaching/separating contacts.
- Implemented a fixed-timestep main loop (60 Hz accumulator with step cap) and pause/resume reset guard to improve simulation consistency.
- Verified syntax with `node --check main.js`, `node --check experiments.js`, and `node --check experiments.extra.js`.

## Notes
- New controls increase complexity and realism but also make tuning more sensitive; default values were chosen to keep scenarios stable.
- `projectile` bounce count intentionally includes wall/obstacle impacts and first ground contacts.

## TODO / Next Suggestions
- Add deterministic stepping (`window.advanceTime(ms)`) and text-state snapshot (`window.render_game_to_text`) for repeatable automated testing.
- Add per-scenario "preset buttons" (e.g., calm wind / crosswind / backspin) to make exploration faster.
