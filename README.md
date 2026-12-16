# B-tree index, from the inside

An animated, interactive look at how a PostgreSQL B-tree index finds one row among millions.

**Live:** https://btree.seusiteup.com.br

It plays on its own. Every step starts with the SQL query it shows:

- **Lookup:** `WHERE id = ...` goes from the root page down one page per level to the leaf. From there it follows the TID to the row in the table. A full table scan runs next to it for comparison.
- **Insert and page split:** when a leaf is full it splits in two, and a *copy* of the separator key moves up. That's why the same number can appear in two levels. An inner page split *moves* its key up instead.
- **Range scan:** `WHERE id > x ORDER BY id LIMIT 5` goes down the tree once, then walks along the linked leaves until the limit is reached.
- **Sequential ids:** inserts from a sequence always land on the rightmost leaf, which splits unevenly, the way PostgreSQL does it.

Pages hold only 4 keys so splits happen often enough to see. At real scale, an 8 KB page holds a few hundred keys, so a million rows fit in a tree about 3 levels tall.

The sliders icon in the corner opens the controls: pause the autoplay, change the speed, insert or find your own numbers, run a range scan, and switch between English and Portuguese.

## Files

- `public/index.html` is the whole app: one file, Canvas 2D, no dependencies besides web fonts.
- `tools/shoot.mjs` takes screenshots at given times, through headless Chrome and the DevTools Protocol.
- `tools/record.mjs` records one full loop frame by frame on a virtual clock, so the video is smooth no matter how slow the capture is:

```
node tools/record.mjs public/index.html frames 1080 1350 30 240
ffmpeg -framerate 30 -i frames/f%05d.jpg -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart btree.mp4
```

Set `CHROME` to your Chrome path if it isn't in the default Windows location.

## Deploy

It is a static Cloudflare Worker: `npx wrangler@4 deploy`.
