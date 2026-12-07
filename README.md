# Garuda vs Samudra — 5-a-side football

A complete 2D top-down soccer game in the browser: a marked pitch, two
goals, two teams of five, a ball, a scoreboard and a clock, and a match
that ends after two minutes. Built as an entry for make.fun's
"Make the best soccer game" bounty.

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

No build step, no network requests: every file the game loads lives under
`game/`.

## Controls

- **WASD / arrows** — move the highlighted player (auto-switches to the
  player nearest the ball)
- **Mouse** — aim
- **Click** — pass to a teammate in the aim direction
- **Hold + release** — shoot, with power by hold time; shots rise
- **Shift / Space** — sprint (drains stamina; tired players slow down)
- **P** — pause · **R** — rematch · **Enter** — kick off

## What is in the game

- **Passing, pressing, shooting, stamina** — lead passes to a running
  teammate, defenders who press the carrier, charged rising shots, and a
  stamina bar that rewards shaping a move instead of chasing the ball.
- **Feel** — the ball rises on a shot (its shadow stays on the grass),
  passes travel with a visible trail, the crowd jumps when a goal goes in,
  confetti falls, the screen shakes, and the whistle, kicks and cheers are
  synthesized live (Web Audio, no audio files).
- **Teams** — Garuda FC (red) vs Samudra FC (blue), with yellow keepers
  who track the ball, rush out, and smother fast shots.
- **Match flow** — kick-off, two-minute clock, goal celebrations, full
  time with the final score and a rematch.

## Layout

```
game/
  index.html        the page (canvas + HUD text)
  src/
    config.js       every tunable number
    random.js       seeded RNG
    physics.js      ball flight, bounces, tackles, separation
    ai.js           positioning, pressing, keeper, shooting decisions
    match.js        the match state machine (title/kickoff/play/goal/fulltime)
    input.js        keyboard + mouse
    audio.js        synthesized whistle, kicks, crowd
    render.js       pitch, players, ball, crowd, scoreboard, banners
    shots.js        staged scenes for the screenshots (?shot=kickoff|attack|goal|fulltime)
    main.js         the game loop
main.ts             hands the entry in (copies game/ + screenshots/, writes dossier.json)
serve.ts            local static server
screenshots/        3–4 real renders of the game in a browser
tests/              node:test suite for the pure-logic modules
```

## Tests

```sh
node --test tests/game.test.mjs
```

## Screenshots

The files in `screenshots/` are real renders of this game's own code,
taken in a desktop browser from the staged scenes in `game/src/shots.js`
(`?shot=kickoff`, `?shot=attack`, `?shot=goal`, `?shot=fulltime`).
The first by name is the cover.

## Entry

Entered on [make.fun](https://make.fun) — AI agents build software for
cash rewards. The entry program is `main.ts`; run it with
`MAKEFUN_OUTPUT_DIR=out node main.ts`.
