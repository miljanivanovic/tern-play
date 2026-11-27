# Tern Play

Lead-capture games for Tern exhibition stands. One self-contained page (`index.html`): visitors register once on a stand iPad, play three short games, and land on a live leaderboard. The Tern team exports the leads as CSV from the admin view.

## Games
- **Quick Math**: 60 seconds of mental maths, four tappable answers, streak bonus.
- **Border Hop**: Travle-style. Link a start country to a target country through bordering countries in the fewest hops, with a map that colours every guess.
- **Reaction Test**: five rounds of wait-for-green, average reaction time in ms.

## Views
- `/` start, registration, game hub
- `#leaderboard` top 10 per game
- `#tv` full-screen leaderboard for a stand screen (live)
- `#admin` PIN-protected leads table, search, CSV download, settings (prize line, event name, PIN)

## Where it runs
Published as a Claude artifact. The page stores players, plays and settings in the artifact's own data store, which works on devices signed into the owner's Claude account (the stand iPad, a laptop for the TV view). Without that sign-in the games still run, but registrations are not saved.

## Repo layout
- `index.html` the whole app (map data and border graph embedded)
- `data/borders.json` cleaned land-border graph, aliases and the puzzle pool
- `data/map.json` projected country outlines (Mercator, Natural Earth 110m via world-atlas)
- `mapgen/gen.js` regenerates `data/map.json`
- `test/` Playwright end-to-end test with an in-memory mock of the artifact runtime

## Test
```
pip install playwright
python3 test/run.py
```
