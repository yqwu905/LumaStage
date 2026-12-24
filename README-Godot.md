# LumaStage Godot Windows alpha

The original UE5 master branch and the earlier Three.js edition are retained.
This branch replaces the UE companion with Godot 4.6 (MIT). No Epic or Unity
account, license activation or paid runner is required.

Run LumaStage.exe after extracting the portable ZIP. The Notebook, reference-pose
estimator (offline), actor and imported GLB geometry, camera/lens catalogue,
Lensfun warp, AI tools, local projects, and image export are the shared frontend.
Select Godot Forward+ for a higher quality rasterized photo, or Compatibility for
a basic non-Vulkan photo; Three.js remains the interactive editing viewport.
Godot executes an actual offscreen SubViewport render, not a screenshot of the
Three.js preview. Forward+ uses approximated multi-point softboxes, PCSS,
screen-space ambient occlusion, indirect lighting and reflections, and approximate
depth of field. Compatibility omits the expensive screen-space effects / DoF
and uses single spot emitters. Neither mode is ray tracing or a calibrated lamp
simulation. The per-object receive-shadow toggle, true area emitter geometry,
exact lens bokeh, continuous Godot viewport, and hardware GPU performance are
not validated. A rendering error is surfaced rather than silently substituting
a Three.js photo. This is an alpha, not UE5 quality parity.

### Reproducible free export

Install official Godot 4.6-stable editor and its matching Windows export
template from the public official release. Run:
```
godot --headless --path Godot --editor --import --quit
godot --headless --path Godot --export-release "Windows Desktop" /absolute/path/LumaStageGodot.exe
cd frontend && npm ci && npm run build
```
Package using scripts/build-godot-windows.py and official Electron 45.8.2
win32-x64 ZIP (SHA verified in assembler). The portable package does not need
the Godot editor. It is unsigned. No browser or provider secret is embedded.

Godot engine MIT and third-party copyright notices are included in Godot/LICENSE.txt
and Godot/COPYRIGHT.txt; existing model/assets licenses are retained.
