# inbox

Drop new material here. Claude Code reads it, updates the site and empties the folder (see `CLAUDE.md`).

## daily/YYYY-MM-DD/

One folder per day, named with the date of the post (for example `daily/2026-12-10/`).

- the images of the works, named in the order of the post: `01.png`, `02.png`, `03.png`, `04.png`
- `sales.csv` (or `sales.json`) with one row per work:

```csv
artist,title,price,type,url
@RJ16848519,The Dark Room,"15,000 tez",primary,
@BoredJosei,Carrying My Self Portrait,0.069 ETH,primary,
```

`type` is `primary` or `secondary`. `url` (the link to the work) is optional.
If there is only the post image (`post.jpg`) and no data file, Claude Code cuts the works out of it and reads the captions.
The post image is published too, in the row of daily posts on the home page.

## weekly/

This folder is ignored by git: what you put here is never published. Only the weekly totals go on the site.

The weekly file with one row per artist: `artist`, `primary` and `secondary` in USD (a `sales` column is optional).
Name it with the week, for example `weekly/2026-12-07_2026-12-13.csv`. The weekly report image can go next to it.
