# Chromospace

Site of a digital art collector: a weekly chart of what digital artists sell, a daily selection of sales, and the collection (NFTs and physical works).

Live at https://chromospace.art (GitHub Pages, branch `main`, root folder). How the site is updated: see `CLAUDE.md`. What to drop where: see `inbox/README.md`.

## Pages

- **Home:** opening words, weekly spend on digital art (tiles, chart, table), the daily selection of sales, every daily post side by side.
- **Collection:** piece of the day, all works grouped by artist or series, the artists and one page per artist.
- **Info:** what the site is, how the data is made, contacts.

## Collection rules

- Works are grouped by **artist**, not by NFT collection. `data/artists.json` decides, in this order: `tokens` → `contracts` → the NFT's own metadata → `collections`.
- Anonymous ephemera have a `series` and no `artist` in `data/physical.json`. They are grouped in the collection but do not appear among the artists (Tickets de chaises, Au Bon Marché, Early generic cards, Cuban cigar labels, Calendars).
- A real artist shown through a few works carries "(Selection)" in the name (Édouard de Beaumont, Beeple).
- `data/exclude.json` hides NFTs: by contract, collection name or single token; `keep` shows single tokens of a hidden contract.
- `data/featured.json` → `pieceOfTheDay` sets the piece of the day by hand for a date. A work that enters the collection is the piece of its day. Every other day a work is picked at random, and the same artist (or series) does not come back for at least two weeks.
- When a photo is replaced under the same name, raise its `v` in `data/physical.json`.
- The Beeple cards are published small and slightly blurred on purpose.

## Automation

- **Every night** the GitHub Action "Daily NFT update" (`.github/workflows/update-nfts.yml`) reads the wallet from the Ethereum blockchain through public nodes (`scripts/chain.mjs`, no key needed), refreshes `data/nfts.json`, the thumbnails (`thumbs/`) and the large views (`views/`), and archives full-size originals in the release `archive`. On a night when no node answers it leaves the data as it is and only warns; it fails, and GitHub sends an email, when the data is more than 3 days old. Until December 2026 it read Blockscout, which now refuses automated requests.
- **Live works.** Some NFTs are code that runs in the browser. Their sheet has a "Run live" button. `data/live.json` lists the works whose page is kept in `live/`, so they run without depending on an IPFS gateway.
- **Daily sales and weekly data** are added from `inbox/` with the scripts in `scripts/` (run by Claude Code).
