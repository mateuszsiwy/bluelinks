# Handshakes

A daily game: get from one Wikipedia article to another using only the links inside articles.
Every link clicked is one handshake, and the fewest handshakes wins.
It is a static site. Articles are loaded straight from Wikipedia by the browser, and progress is kept in `localStorage`.

## Run

```
npm install
npm run dev
npm run build
```

`npm run build` writes the finished site to `dist/`.

## Deploy

GitHub Pages, free for public repositories. Push to `main`, and in the repository's
Settings > Pages set the source to "GitHub Actions". `.github/workflows/deploy.yml` then
builds and publishes the site on every push.

The site is plain static files, so `dist/` can be moved to any other host without changes.

## Puzzles

- `scripts/pairs.txt` lists the routes in play order. Add new ones **at the end**: changing the order changes which day gets which puzzle.
- `npm run puzzles` finds a route of 2 or 3 clicks for each new pair and saves it to `src/puzzles.json`. Pairs without one are reported and left out. Wikipedia limits request rates, so expect pauses.
- Puzzle No. 1 falls on the `LAUNCH` date in `src/state.ts`. After the last puzzle the list starts over.
- The day changes at midnight in the player's own time zone.

Article content is from Wikipedia, CC BY-SA 4.0. Keep the credit in the footer.
