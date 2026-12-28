# Tiles

Ground, walls and water that join without seams. Read for tilesets and their export. Which cell gets which material belongs to `procedural-gen`; layout and routes belong to `level-design`.

## Pick

| Symptom or need | Section |
|---|---|
| The image model's tilesheet has broken edges | Swatch then mask |
| Which tile set: 16, 47, dual grid | Corner, blob, dual grid |
| A line shows between tiles of the same material | Seams |
| Thin lines of another tile appear when the camera moves | Padding |
| Open the set in Tiled | Tiled |
| Use it in Godot | Godot |
| Use it in Phaser | Phaser |
| The ground looks like wallpaper | Repetition |

## Swatch then mask

- What: the image model paints one seamless picture per material. Code cuts every edge from a mask. No model has drawn a correct set of edge tiles in one sheet in our tries, so do not ask for one.
- How: ask for a flat, top view, square texture with even light and no focal object. Then measure it and build:

```bash
bun scripts/autotile.ts seam grass.png
bun scripts/autotile.ts build dirt.png grass.png art/terrain --tile 64
```

  It writes `atlas.png`, `tileset.tsj`, `tiles.json` and `preview.png`. The first material is the lower one. For pixel art add `--nearest` and give a swatch at the tile size or a whole multiple of it.
- A swatch that does not tile is refused. To repair one, shift it by half its size in both directions, so the bad edge becomes a cross in the middle, and ask the model to repaint only the cross (`nano-banana-3`, masked edit). Measure again. Mirroring the swatch also tiles, but the symmetry shows.
- Skip when: each tile is a different object (furniture, props). Cut those from a sheet.
- Check: open `preview.png`. Look at straight runs, corners and a long diagonal.

## Corner, blob, dual grid

| Set | Tiles per material pair | A tile is chosen by | Use when |
|---|---|---|---|
| Corner (Wang), dual grid | 16 | the 4 data cells at its corners | terrain: grass, dirt, sand, water. The default here |
| Blob | 47 | its own cell and 8 neighbours | the visible tile must be the data cell, for example walls with collision per cell |

Dual grid: keep a data grid of W+1 by H+1 cells and draw W by H tiles, moved half a tile right and down. The mask is `TL + 2 TR + 4 BL + 8 BR`, one bit per upper corner:

```ts
const mask = maskAt(grid, x, y); // scripts/autotile.ts
layer.set(x, y, mask + 16 * variant);
```

Collision stays on the data grid and on the server. The tiles are only the picture.

- A lone cell draws as a small round patch, and two cells that touch only by a corner do not join. This is how a corner set works. A path needs cells that share a side.
- `autotile.ts` does not make the 47 blob set. If you need one, draw it from the same swatches and prove it the same way.
- Three materials: build one set per pair (water and sand, sand and grass) and stack them as layers. Upper layers need a transparent lower material, which this script does not write yet.

## Seams

A seam is a promise: the pixels on each side of a tile edge come from one continuous picture. `autotile.ts` keeps it this way:

- Each material repeats once per tile, so any two tiles agree on it.
- Near a side, the edge runs straight out of the middle of that side and depends only on the two corners of that side.
- The wobble noise has a whole number of cycles per tile.
- Variants change interiors only. The pixels near a border are the base tile's.

`build` proves it: a random map assembled from the tiles must equal the same map rendered in one pass, with 0 wrong pixels, and a second run with noise that does not wrap must show wrong pixels. A proof that cannot fail proves nothing.

If the style is too wide for the tile (`--outline`, `--shadow`, `--soft`, `--warp`), the script refuses and says the limit.

Long diagonals in a 16 tile set show a small shoulder once per tile. More `--warp` and more variants hide it. If it still shows, keep diagonal runs short in the level.

## Padding

- What: with a fractional camera or zoom, a tile can sample one pixel of its neighbour in the atlas.
- How: each tile is stored with its border pixels repeated (`--pad 2`), so `margin` is the pad and `spacing` is twice the pad. Pass both to the engine. Forgetting them shifts every tile.
- Best on: every atlas. Use nearest filtering for pixel art, and no mipmaps unless the atlas was built for them.
- Check: scroll slowly at zoom 1.5 over a light and a dark tile.

## Repetition

The material repeats every tile. `--variants 3` moves patches inside each tile and changes the inner wobble. If it still reads as a grid: paint a quieter swatch (no large spot that stands out), or scatter props on top (`procedural-gen`). A larger tile shows the same swatch bigger, so fewer repeats cross the screen.

## Tiled

`tileset.tsj` carries a corner Wang set named after `--name`: color 1 is lower, color 2 is upper. Add it to a map, pick the terrain brush and paint. Tiles with the same corners are chosen at random, so the variants mix.

`autotile.ts` follows the documented JSON format. It was not opened in the Tiled editor.

## Godot

```bash
godot --headless --path . --script res://godot_tileset.gd -- res://art/terrain/tiles.json res://art/terrain/terrain.tres
```

`boilerplate/godot_tileset.gd` builds the TileSet with a "match corners" terrain set. Checked with a headless run on Godot 4.8.

- Dual grid: give the `TileMapLayer` a position of half a tile and set cells from the mask: `layer.set_cell(Vector2i(x, y), 0, Vector2i(mask % 4, mask / 4 + 4 * variant))`.
- Terrain brush from code: `set_cells_terrain_connect(cells, 0, 1, false)`. With the last argument left `true`, edge cells come out empty.
- Padding: the margins and separation are set for you.

## Phaser

- Embed the tileset in the Tiled map: Phaser does not load external tileset files. Save the layer as CSV or uncompressed Base64.
- `map.addTilesetImage(name, key, 64, 64, 2, 4)`: the last two are margin and spacing. A Tiled map already holds them.
- Without Tiled: `this.make.tilemap({ data, tileWidth: 64, tileHeight: 64 })` with `data[y][x] = mask + 16 * variant`, and the same margin and spacing in `addTilesetImage`.

Not run here: check the first map by eye.
