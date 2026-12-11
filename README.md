# The Long Hold

[![CI](https://github.com/danhquach/idle-defender/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/danhquach/idle-defender/actions/workflows/ci.yml)
[![GitHub Pages](https://github.com/danhquach/idle-defender/actions/workflows/pages.yml/badge.svg)](https://github.com/danhquach/idle-defender/actions/workflows/pages.yml)

**Play the test build:** <https://danhquach.github.io/idle-defender/>

![A timed horde: the Gunship Run helicopter fires on the swarm while the squad holds the wall](docs/screenshots/fight.jpg)

A zombie-survival base-defence game for the browser. Years after doomsday,
you command the last survivors behind a wall. Each horde is a hands-on
roguelite fight against the clock; between hordes you research, gear up the
squad and send patrols across the world map to loot the ruins while you're
away.

## Highlights

- **Timed hordes.** Every horde is a 2:30 clock (3:30 on a boss horde) of
  endless spawns that speed up, with swarm surges and a final rush. The clock
  runs out, you clear the field, you win. Later hordes bring faster, tougher
  enemies.
- **Two squad skills.** The Airstrike bombs an area you pick; Gunship Run
  calls in a helicopter whose door gun hunts the worst enemy or the thickest
  group. Each can fire on Auto.
- **A roguelite run inside every fight.** Kills level the squad up mid-fight:
  pick one of three cards from 33 (stats, ammo behaviours, barriers, combo
  cards), with reroll, skip and ban. Start a horde with an ammo card and a
  throwable of your choice.
- **Research Center.** Spend Scrap across five tabs: wall, wire, ammo and
  mortar Upgrades; Ammo & throwables up to Mk III; Skills; Gun grades; and
  Logistics (Auto Best Gun, Auto Salvage, Combine all, Upgrade squad, Card
  Block and more).
- **Loot that matters.** Ten guns with roles and traits across seven grades,
  Rusty to Mythic. Upgrade, combine, salvage and craft them; survivors level up
  and carry professions that suit some guns.
- **A camp that runs while you're away.** Up to 8 survivors in the squad and
  a camp of up to 40. Bench teams go on real-time patrols to loot the world
  map, even with the game closed.
- **Bosses and harder modes.** A Mutated Horror boss every 10th horde, bosses
  with squad skills (Toxic Bomb, Howl, Fling), themed hordes built around one
  enemy kind, and Nightmare and Hell, where enemies resist some gun classes.
- **Plays anywhere.** Desktop, tablet and phone (landscape, with a touch shell
  of its own). A loss costs nothing: the same horde comes again.

## Screenshots

|                                                                                 |                                                                                             |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| ![Level up: pick one of three cards](docs/screenshots/level-up.jpg)             | ![The Research Center's Upgrades tab](docs/screenshots/research.jpg)                        |
| Level up mid-fight: one of three cards                                          | The Research Center: five tabs of Scrap upgrades                                            |
| ![The Roster: squad, bench and the shown survivor](docs/screenshots/roster.jpg) | ![The Weapons tab: squad guns, the stash and a gun's details](docs/screenshots/weapons.jpg) |
| The Roster: a squad of 8, the bench, levels and professions                     | Weapons: the squad's guns, the stash and a gun's details                                    |
| ![The World map: four places to send a patrol](docs/screenshots/world-map.jpg)  | ![The Cards index in the Menu](docs/screenshots/cards.jpg)                                  |
| The World map: patrols loot the ruins in real time                              | The Cards index: every card and how to unlock it                                            |

![The title screen](docs/screenshots/title.jpg)

The game saves in the browser (with a backup code to move a save). The full
game (base building, power, research lab) sits behind the same code. The
design is [`docs/design.md`](docs/design.md); work is tracked in GitHub
issues.

## Codebase status

- **Version** 0.5.x, a test build; every merged PR raises it (0.5.303 at the
  time of writing). Built with Vite and TypeScript, plain DOM for the menus
  and a 2D canvas for the fight.
- **Layout** ([`docs/architecture.md`](docs/architecture.md) is the code map):
  - `src/core/`: the pure simulation, `tick(state, dt)` (about 21.1k lines in
    50 files). No DOM, storage or UI imports (enforced by ESLint); randomness
    only through a seeded RNG, so a fight replays the same from its seed.
  - `src/ui/`: the page, canvas renderer, HUD, camp window and Research
    Center (about 34.5k lines in 77 files, plus 14.7k lines of CSS).
  - `src/storage/`: the versioned save, read back through allow-list
    validators, settings and the backup code (about 2.7k lines).
  - ESLint caps every file at 2,500 lines; a file near the cap is split by job.
- **Tests:**
  - about 6,300 unit tests in 286 files (Vitest, jsdom for the UI);
  - 29 balance test files that play full fights to keep the difficulty
    curve, guns and cards in line;
  - 745 browser layout tests in 31 files (Playwright, real Chromium) that
    check the built game at desktop 16:10, 16:9 and 21:9, iPad and phone
    sizes: nothing cut off, nothing overlapping.

  CI runs lint, build, the unit and browser tests on every PR, and the
  balance tests when a PR touches the simulation; the PR merges only when all
  pass.

- **Art and sound:** generated sprite art built from `art-src/` by
  `tools/art/`; third-party assets are credited in
  [`docs/art-credits.md`](docs/art-credits.md) and
  [`docs/audio-credits.md`](docs/audio-credits.md).

## Develop

Needs Node 20.19+ or 22.12+.

```sh
npm ci             # install (also points git at the pre-push hook)
npm run dev        # local dev server
npm run lint       # type-check, ESLint, Prettier
npm test           # unit tests (Vitest), without the balance tests
npm run test:balance  # balance tests (src/core/balance/); one file: npx vitest run <file>
npm run test:ui    # browser layout tests (Playwright): builds, then serves the build
npm run build      # production build in dist/
```

The balance tests play many full fights. Their results are kept in
`.cache/balance/` (git-ignored) under a hash of the simulation code
(`src/core`), Node's version and the test file, so a run with neither
changed replays nothing and takes seconds. Only the current code's
results are kept, so switching to a branch with other `src/core` code
replays them. `BALANCE_CACHE=off` plays everything.

Every PR to `main` raises the version in `package.json`; CI and the pre-push
hook check it.

CI splits the unit tests across seven jobs that run at once, because the
balance tests (`src/core/balance/`) play many full fights and take most of
the time. A new test file runs in the last job ("Lint, build, other unit")
unless you add it to another group in `.github/workflows/ci.yml`. Each job
keeps its balance results in the Actions cache, and a PR that leaves
`src/core` alone skips the balance jobs. The browser tests run in four
shards at once.

## License

[MIT](LICENSE)
