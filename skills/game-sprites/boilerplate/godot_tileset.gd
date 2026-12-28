## Builds a Godot 4 TileSet with corner terrain bits from autotile.ts output, and saves it.
##
##   godot --headless --path <project> --script res://godot_tileset.gd -- \
##       res://art/terrain/tiles.json res://art/terrain/terrain.tres
##
## Contract: tiles.json sits beside the atlas it names. A mask is TL=1, TR=2,
## BL=4, BR=8 (the corner holds the upper terrain). Terrain 0 is lower, 1 is
## upper. An atlas under res:// that Godot has imported is referenced; any other
## is stored inside the TileSet. Margin and separation are pixels.
##
## To paint with the terrain brush from code, pass ignore_empty_terrains = false:
## layer.set_cells_terrain_connect(cells, 0, 1, false)
##
## Checked with a headless run on Godot 4.8.
extends SceneTree

const CORNERS := {
	1: TileSet.CELL_NEIGHBOR_TOP_LEFT_CORNER,
	2: TileSet.CELL_NEIGHBOR_TOP_RIGHT_CORNER,
	4: TileSet.CELL_NEIGHBOR_BOTTOM_LEFT_CORNER,
	8: TileSet.CELL_NEIGHBOR_BOTTOM_RIGHT_CORNER,
}


func _init() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() != 2:
		_stop("usage: -- <tiles.json> <out.tres>")
		return
	var text := FileAccess.get_file_as_string(args[0])
	var data: Variant = JSON.parse_string(text) if text != "" else null
	if not data is Dictionary or not data.has_all(["image", "tile", "margin", "spacing", "columns", "tiles"]):
		_stop("%s: not a tiles.json from autotile.ts" % args[0])
		return
	var image_path := args[0].get_base_dir().path_join(data["image"])
	var texture: Texture2D = null
	if image_path.begins_with("res://") and ResourceLoader.exists(image_path):
		texture = load(image_path)
	elif FileAccess.file_exists(image_path):
		texture = ImageTexture.create_from_image(Image.load_from_file(image_path))
	if texture == null:
		_stop("cannot read the atlas %s" % image_path)
		return

	var side := int(data["tile"])
	var tile_set := TileSet.new()
	tile_set.tile_size = Vector2i(side, side)
	tile_set.add_terrain_set()
	tile_set.set_terrain_set_mode(0, TileSet.TERRAIN_MODE_MATCH_CORNERS)
	var colors := [Color("3c8c3c"), Color("b4783c")]
	for i in 2:
		tile_set.add_terrain(0)
		tile_set.set_terrain_name(0, i, data.get("terrains", ["lower", "upper"])[i])
		tile_set.set_terrain_color(0, i, colors[i])

	var source := TileSetAtlasSource.new()
	source.texture = texture
	source.margins = Vector2i(int(data["margin"]), int(data["margin"]))
	source.separation = Vector2i(int(data["spacing"]), int(data["spacing"]))
	source.texture_region_size = Vector2i(side, side)
	tile_set.add_source(source, 0)

	for tile: Dictionary in data["tiles"]:
		var id := int(tile["id"])
		var coords := Vector2i(id % int(data["columns"]), id / int(data["columns"]))
		var mask := int(tile["mask"])
		source.create_tile(coords)
		var info := source.get_tile_data(coords, 0)
		info.terrain_set = 0
		for bit: int in CORNERS:
			var upper := 1 if mask & bit else 0
			info.set_terrain_peering_bit(CORNERS[bit], upper)
		# The centre only matters to the terrain brush. With this rule a painted block
		# comes out with the right edge and outer corner tiles (checked on 4.8).
		info.terrain = 1 if mask != 0 else 0

	var error := ResourceSaver.save(tile_set, args[1])
	if error != OK:
		_stop("cannot save %s: %s" % [args[1], error_string(error)])
		return
	print(JSON.stringify({"out": args[1], "tiles": source.get_tiles_count(), "tile": side}))
	quit()


func _stop(message: String) -> void:
	printerr("godot_tileset.gd: " + message)
	quit(1)
