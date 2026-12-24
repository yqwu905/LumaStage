extends Node
# One local job at a time. All geometry arrives pre-baked in glTF meters;
# Godot shares glTF's Y-up axes. No reconstruction of the actor.
var bridge_dir: String = ""
var active := false
var job_seen := {}
var photo: SubViewport
var stage: Node3D
var camera: Camera3D
var world_environment: WorldEnvironment

func _ready() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--bridge-dir="):
			bridge_dir = arg.trim_prefix("--bridge-dir=")
	if bridge_dir.is_empty():
		push_error("Expected -- --bridge-dir=PATH")
		get_tree().quit(2)
		return
	if not DirAccess.dir_exists_absolute(bridge_dir.path_join("jobs")):
		get_tree().quit(2)
		return
	# The tiny status window is separate from the offscreen photo framebuffer.
	var label := Label.new()
	label.text = "LumaStage Godot rendering worker"
	add_child(label)
	var timer := Timer.new()
	timer.wait_time = 0.1
	timer.timeout.connect(_poll)
	add_child(timer)
	timer.start()

func _poll() -> void:
	if active:
		return
	var root := bridge_dir.path_join("jobs")
	for jid in DirAccess.get_directories_at(root):
		if not _valid_id(jid) or job_seen.has(jid):
			continue
		var folder := root.path_join(jid)
		if not FileAccess.file_exists(folder.path_join("ready")):
			continue
		job_seen[jid] = true
		active = true
		await _render(folder, jid)
		active = false
		# Only keep the active/completed job until the client removes it.
		for old in job_seen.keys():
			if not DirAccess.dir_exists_absolute(root.path_join(old)):
				job_seen.erase(old)
		break

func _valid_id(id: String) -> bool:
	if id.length() != 36:
		return false
	for ch in id:
		if not "abcdef0123456789-".contains(ch):
			return false
	return true

func _valid_hash(hash: String) -> bool:
	if hash.length() != 64:
		return false
	for ch in hash:
		if not "abcdef0123456789".contains(ch):
			return false
	return true

func _finish(folder: String, id: String, mode: String, error: String) -> void:
	var receipt := {"id": id, "runtime": "godot", "mode": mode, "engineVersion": Engine.get_version_info()["string"], "ok": error.is_empty(), "error": error}
	var target := folder.path_join("result.json")
	var f := FileAccess.open(target + ".tmp", FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(receipt))
		f.close()
		DirAccess.rename_absolute(target + ".tmp", target)

func _v(a: Array) -> Vector3:
	return Vector3(float(a[0]), float(a[1]), float(a[2]))

func _aim(n: Node3D, p: Vector3, t: Vector3, roll: float) -> void:
	n.position = p
	var direction := t - p
	if direction.length_squared() < 0.000001:
		direction = Vector3.FORWARD
	var up := Vector3.UP if abs(direction.normalized().dot(Vector3.UP)) < 0.999 else Vector3.BACK
	n.look_at(p + direction, up)
	n.rotate_object_local(Vector3.BACK, deg_to_rad(-roll))

func _adjust_meshes(node: Node) -> void:
	if node is MeshInstance3D:
		var mesh := node as MeshInstance3D
		if String(mesh.name).begins_with("NOCAST_"):
			mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.gi_mode = GeometryInstance3D.GI_MODE_STATIC
		# Godot's StandardMaterial does not have a general per-object
		# receive-shadow toggle; preserve casting, disclose receiving limitation.
	for child in node.get_children():
		_adjust_meshes(child)

func _load_glb(hash: String) -> Node:
	if not _valid_hash(hash):
		return null
	var file := bridge_dir.path_join("assets").path_join(hash + ".glb")
	if not FileAccess.file_exists(file) or FileAccess.get_sha256(file) != hash:
		return null
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(file, state) != OK:
		return null
	var result := doc.generate_scene(state)
	if result:
		_adjust_meshes(result)
	return result

func _kelvin(k: float) -> Color:
	var t := clampf(k,1000,16000) / 100.0
	var r := 255.0 if t <= 66.0 else 329.698727446 * pow(t-60.0,-0.1332047592)
	var g := 99.4708025861 * log(t) - 161.1195681661 if t <= 66.0 else 288.1221695283 * pow(t-60.0,-0.0755148492)
	var b := 255.0 if t >= 66.0 else (0.0 if t <= 19.0 else 138.5177312231 * log(t-10.0) - 305.0447927307)
	return Color(clampf(r/255.0,0,1),clampf(g/255.0,0,1),clampf(b/255.0,0,1))

func _light(l: Dictionary, use_forward: bool) -> void:
	if float(l.power) <= 0.0:
		return
	var rig := Node3D.new()
	stage.add_child(rig)
	_aim(rig, _v(l.p), _v(l.t), float(l.roll))
	# All lights are real SpotLight3D shadow casters. Forward+ uses PCSS
	# and a four-point source approximation for a rectangular/disk emitter.
	# Compatibility uses one point per fixture to stay within light limits.
	var offsets: Array[Vector2] = [Vector2.ZERO]
	if use_forward and l.shape != "bare":
		offsets = [Vector2(-0.25,-0.25), Vector2(-0.25,0.25), Vector2(0.25,-0.25), Vector2(0.25,0.25)]
	var width := float(l.w) / 100.0
	var height := float(l.h) / 100.0
	for offset in offsets:
		var light := SpotLight3D.new()
		rig.add_child(light)
		light.position = Vector3(offset.x * width, offset.y * height, 0)
		light.look_at(_v(l.t), rig.global_transform.basis.y)
		light.light_color = _kelvin(float(l.temp))
		light.light_energy = float(l.power) * float(l.transmission) / (50.0 * offsets.size())
		light.spot_range = 25.0
		light.spot_attenuation = 2.0
		light.spot_angle = float(l.beam)
		light.spot_angle_attenuation = 1.0
		light.shadow_enabled = true
		light.shadow_bias = 0.06
		light.shadow_normal_bias = 0.15
		light.light_size = maxf(width,height) / (2.0 * sqrt(float(offsets.size()))) if use_forward else 0.0
		light.shadow_blur = 1.0

func _render(folder: String, id: String) -> void:
	var value: Variant = JSON.parse_string(FileAccess.get_file_as_string(folder.path_join("request.json")))
	if not value is Dictionary:
		_finish(folder,id,"","Invalid request")
		return
	var s: Dictionary = value
	var mode := String(s.get("mode",""))
	var actual := RenderingServer.get_current_rendering_method()
	if s.get("id") != id or not mode in ["forward","compatibility"] or (mode == "forward" and actual != "forward_plus") or (mode == "compatibility" and actual != "gl_compatibility") or DisplayServer.get_name() == "headless":
		_finish(folder,id,mode,"Requested GPU rendering method unavailable: " + actual)
		return
	var out: Dictionary = s.output
	var cw := int(out.rawWidth)
	var ch := int(out.rawHeight)
	if cw < 100 or ch < 100 or cw > 3750 or ch > 3750:
		_finish(folder,id,mode,"Invalid viewport size")
		return
	if photo:
		remove_child(photo)
		photo.queue_free()
	photo = SubViewport.new()
	photo.size = Vector2i(cw,ch)
	photo.own_world_3d = true
	photo.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	photo.msaa_3d = Viewport.MSAA_4X if int(s.samples)>=4 else Viewport.MSAA_DISABLED
	add_child(photo)
	stage = Node3D.new()
	photo.add_child(stage)
	for key in ["avatar","environment"]:
		var instance := _load_glb(String(s.assets[key]))
		if not instance:
			_finish(folder,id,mode,"GLB import or integrity check failed: "+key)
			return
		stage.add_child(instance)
	world_environment = WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color.from_string(s.room.bg,Color.GRAY)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color.WHITE
	env.ambient_light_energy = float(s.room.ambient)
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure = pow(2.0,float(s.room.ev))
	if mode == "forward":
		env.ssao_enabled = true
		env.ssil_enabled = true
		env.ssr_enabled = true
	world_environment.environment = env
	stage.add_child(world_environment)
	camera = Camera3D.new()
	stage.add_child(camera)
	var c: Dictionary = s.camera
	_aim(camera,_v(c.p),_v(c.t),float(c.roll))
	camera.keep_aspect = Camera3D.KEEP_HEIGHT
	camera.fov = rad_to_deg(2.0 * atan(float(c.filmbackHeight) / (2.0 * float(c.mm))))
	camera.near = 0.01
	camera.far = 200.0
	if mode == "forward":
		var attributes := CameraAttributesPractical.new()
		var focus := float(c.focusM)
		var fstop := float(c.aperture)
		# A bounded visual DoF approximation, not measured lens bokeh.
		attributes.dof_blur_far_enabled = true
		attributes.dof_blur_near_enabled = true
		attributes.dof_blur_far_distance = focus + 0.04
		attributes.dof_blur_near_distance = maxf(0.01,focus - 0.04)
		attributes.dof_blur_far_transition = maxf(0.08, focus * fstop / 12.0)
		attributes.dof_blur_near_transition = maxf(0.08, focus * fstop / 12.0)
		attributes.dof_blur_amount = clampf(0.25 / fstop,0.0,0.25)
		camera.attributes = attributes
	camera.current = true
	for l in s.lights:
		_light(l, mode == "forward")
	# Let temporal screen-space effects settle; this is not path tracing.
	for i in range(clampi(int(s.samples),4,32)):
		await RenderingServer.frame_post_draw
	var img := photo.get_texture().get_image()
	if img == null or img.is_empty() or img.get_width()!=cw or img.get_height()!=ch:
		_finish(folder,id,mode,"No valid offscreen frame")
		return
	var rc := img.save_png(folder.path_join("render.png"))
	photo.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_finish(folder,id,mode,"" if rc == OK else "PNG write failure")
