"""Generate the original Ruby Spins 3D cut ruby (GLB) and 1:1 studio fallback stills.

Shared geometry, camera, tilt angle (matching the 2D spinning-top logo), single wide
incoming white beam, and 7-ray rainbow chromatic dispersion match Three.js 1:1.

Run headlessly with:
    blender --background --python scripts/blender/build_ruby.py
"""

from __future__ import annotations

import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = ROOT / "public" / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)


# Shared Three.js Y-up scene constants converted to Blender Z-up via t2b(x, y, z) = (x, -z, y)
CAMERA_FOV_DEG = 34.0
CAMERA_POS_THREE = (0.0, 0.85, 4.95)
CAMERA_TARGET_THREE = (0.0, -0.06, 0.0)

# Logo-matched tilt: top crown leans gently upper-left (+16 deg Z), culet points lower-right,
# gentle forward pitch (+10 deg X) showing table, crown facets, and sharp pointed pavilion.
RUBY_TILT_X_DEG = 10.0
RUBY_TILT_Z_DEG = 16.0
RUBY_INITIAL_SPIN_Y_DEG = 22.5

INCOMING_CORE = {
    "origin": (-0.50, 0.24, 0.04),
    "direction": (-0.90, 0.43, -0.04),
    "length": 3.2,
    "r_start": 0.13,
    "r_end": 0.34,
    "color": (1.0, 0.99, 1.0),
    "strength": 2.4,
    "alpha": 0.68,
}

INCOMING_HALO = {
    "origin": (-0.50, 0.24, 0.04),
    "direction": (-0.90, 0.43, -0.04),
    "length": 3.1,
    "r_start": 0.24,
    "r_end": 0.58,
    "color": (1.0, 0.94, 0.97),
    "strength": 1.4,
    "alpha": 0.24,
}

# 7 rainbow spectral dispersion beams fanning out from the right facets in physical prism order
RAINBOW_BEAMS = [
    # (name, origin_three, dir_three, length, r_start, r_end, rgb, strength, alpha)
    ("Dispersion_Red", (0.36, 0.20, 0.02), (0.90, 0.43, 0.04), 3.2, 0.055, 0.28, (1.0, 0.10, 0.24), 1.95, 0.60),
    ("Dispersion_Orange", (0.41, 0.13, 0.03), (0.95, 0.27, 0.05), 3.15, 0.05, 0.26, (1.0, 0.42, 0.10), 1.85, 0.54),
    ("Dispersion_Gold", (0.43, 0.06, 0.04), (0.98, 0.11, 0.06), 3.1, 0.048, 0.25, (1.0, 0.84, 0.12), 1.75, 0.50),
    ("Dispersion_Emerald", (0.42, -0.01, 0.04), (0.99, -0.06, 0.06), 3.1, 0.048, 0.25, (0.10, 0.92, 0.52), 1.75, 0.48),
    ("Dispersion_Cyan", (0.39, -0.09, 0.04), (0.96, -0.22, 0.05), 3.1, 0.048, 0.26, (0.08, 0.84, 0.98), 1.80, 0.50),
    ("Dispersion_Blue", (0.34, -0.17, 0.03), (0.91, -0.38, 0.04), 3.15, 0.05, 0.27, (0.20, 0.46, 1.0), 1.85, 0.52),
    ("Dispersion_Violet", (0.27, -0.25, 0.02), (0.83, -0.53, 0.03), 3.15, 0.05, 0.28, (0.68, 0.26, 1.0), 1.90, 0.54),
]


def t2b(v: tuple[float, float, float]) -> Vector:
    """Convert Three.js Y-up vector (x, y, z) to Blender Z-up vector (x, -z, y)."""
    return Vector((v[0], -v[2], v[1]))


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_cut_ruby_mesh(name: str = "CutRuby") -> bpy.types.Object:
    """Build a 57-facet brilliant-cut ruby matching the spinning-top logo silhouette."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    n = 8
    r_table = 0.57
    z_table = 0.36

    r_star = 0.80
    z_star = 0.21

    r_girdle = 1.00
    z_girdle_top = 0.030
    z_girdle_bot = -0.026

    r_pav_mid = 0.31
    z_pav_mid = -0.70

    z_culet = -0.98

    table_verts = [
        bm.verts.new(
            (
                r_table * math.cos(2 * math.pi * k / n),
                r_table * math.sin(2 * math.pi * k / n),
                z_table,
            )
        )
        for k in range(n)
    ]

    star_verts = [
        bm.verts.new(
            (
                r_star * math.cos(2 * math.pi * (k + 0.5) / n),
                r_star * math.sin(2 * math.pi * (k + 0.5) / n),
                z_star,
            )
        )
        for k in range(n)
    ]

    girdle_top = [
        bm.verts.new(
            (
                r_girdle * math.cos(2 * math.pi * m / (2 * n)),
                r_girdle * math.sin(2 * math.pi * m / (2 * n)),
                z_girdle_top,
            )
        )
        for m in range(2 * n)
    ]

    girdle_bot = [
        bm.verts.new(
            (
                r_girdle * math.cos(2 * math.pi * m / (2 * n)),
                r_girdle * math.sin(2 * math.pi * m / (2 * n)),
                z_girdle_bot,
            )
        )
        for m in range(2 * n)
    ]

    pav_mid = [
        bm.verts.new(
            (
                r_pav_mid * math.cos(2 * math.pi * (k + 0.5) / n),
                r_pav_mid * math.sin(2 * math.pi * (k + 0.5) / n),
                z_pav_mid,
            )
        )
        for k in range(n)
    ]

    culet = bm.verts.new((0.0, 0.0, z_culet))

    # 1. Octagonal table
    bm.faces.new(table_verts)

    # 2. Crown facets (star, bezel, upper girdle)
    for k in range(n):
        kn = (k + 1) % n
        g_main = girdle_top[2 * k]
        g_half = girdle_top[2 * k + 1]
        g_next = girdle_top[(2 * k + 2) % (2 * n)]
        s_prev = star_verts[(k - 1) % n]
        s_curr = star_verts[k]

        bm.faces.new((table_verts[k], table_verts[kn], s_curr))
        bm.faces.new((table_verts[k], s_curr, g_main))
        bm.faces.new((table_verts[k], g_main, s_prev))
        bm.faces.new((s_curr, g_half, g_main))
        bm.faces.new((s_curr, g_next, g_half))

    # 3. 16-sided girdle band
    for m in range(2 * n):
        mn = (m + 1) % (2 * n)
        bm.faces.new((girdle_top[m], girdle_top[mn], girdle_bot[mn], girdle_bot[m]))

    # 4. Pavilion facets tapering cleanly to the spinning-top culet
    for k in range(n):
        g_main = girdle_bot[2 * k]
        g_half = girdle_bot[2 * k + 1]
        g_next = girdle_bot[(2 * k + 2) % (2 * n)]
        p_prev = pav_mid[(k - 1) % n]
        p_curr = pav_mid[k]

        bm.faces.new((g_main, g_half, p_curr))
        bm.faces.new((g_half, g_next, p_curr))
        bm.faces.new((g_main, p_curr, culet))
        bm.faces.new((g_main, culet, p_prev))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)

    # Center visual mass vertically around z = 0
    for v in bm.verts:
        v.co.z += 0.25

    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    mesh.update()
    return obj


def make_ruby_material() -> bpy.types.Material:
    """Physically-based corundum ruby (IOR 1.77) with vivid crimson internal depth."""
    mat = bpy.data.materials.new("RubyCorundum")
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (560, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 140)
    bsdf.inputs["Base Color"].default_value = (0.98, 0.09, 0.20, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.024
    bsdf.inputs["IOR"].default_value = 1.77
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.96
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 0.96
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.012
        bsdf.inputs["Coat IOR"].default_value = 1.77
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.92

    vol_abs = nt.nodes.new("ShaderNodeVolumeAbsorption")
    vol_abs.location = (200, -160)
    vol_abs.inputs["Color"].default_value = (0.82, 0.015, 0.07, 1.0)
    vol_abs.inputs["Density"].default_value = 1.55

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    nt.links.new(vol_abs.outputs["Volume"], out.inputs["Volume"])
    return mat


def make_alpha_beam_material(
    name: str,
    color: tuple[float, float, float],
    strength: float,
    max_alpha: float,
    fade_power: float = 3.2,
) -> bpy.types.Material:
    """Optical light shaft with true RGBA alpha so transparent PNG/WebP stills keep crisp glow."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (940, 40)

    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-640, 120)

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-440, 140)

    # Smooth axial fade: 0 at ruby origin -> quick rise -> exact 0 well before cone end (zero cap edge)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-200, 180)
    ramp.color_ramp.interpolation = "EASE"
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e1 = ramp.color_ramp.elements.new(0.10)
    e1.color = (1.0, 1.0, 1.0, 1.0)
    e2 = ramp.color_ramp.elements.new(0.42)
    e2.color = (0.38, 0.38, 0.38, 1.0)
    e3 = ramp.color_ramp.elements.new(0.74)
    e3.color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[-1].position = 1.0
    ramp.color_ramp.elements[-1].color = (0.0, 0.0, 0.0, 1.0)

    # Soft radial Gaussian cross-section
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.location = (-440, -140)
    lw.inputs["Blend"].default_value = 0.5

    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.location = (-220, -140)
    inv.inputs[0].default_value = 1.0

    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.location = (-20, -140)
    pw.inputs[1].default_value = fade_power

    mul_profile = nt.nodes.new("ShaderNodeMath")
    mul_profile.operation = "MULTIPLY"
    mul_profile.location = (180, 40)

    mul_alpha = nt.nodes.new("ShaderNodeMath")
    mul_alpha.operation = "MULTIPLY"
    mul_alpha.use_clamp = True
    mul_alpha.location = (380, 120)
    mul_alpha.inputs[1].default_value = max_alpha

    emit = nt.nodes.new("ShaderNodeEmission")
    emit.location = (440, -100)
    emit.inputs["Color"].default_value = (*color, 1.0)
    emit.inputs["Strength"].default_value = strength

    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (440, 260)

    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (700, 40)

    nt.links.new(tex.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(lw.outputs["Facing"], inv.inputs[1])
    nt.links.new(inv.outputs["Value"], pw.inputs[0])
    nt.links.new(ramp.outputs["Color"], mul_profile.inputs[0])
    nt.links.new(pw.outputs["Value"], mul_profile.inputs[1])
    nt.links.new(mul_profile.outputs["Value"], mul_alpha.inputs[0])
    nt.links.new(mul_alpha.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def add_beam_three(
    name: str,
    origin_three: tuple[float, float, float],
    direction_three: tuple[float, float, float],
    length: float,
    radius_start: float,
    radius_end: float,
    color: tuple[float, float, float],
    strength: float,
    max_alpha: float,
    fade_power: float = 3.2,
) -> bpy.types.Object:
    """Create a tapered light ray defined in Three.js coordinates and placed 1:1 in Blender."""
    bpy.ops.mesh.primitive_cone_add(
        vertices=48,
        radius1=radius_start,
        radius2=radius_end,
        depth=length,
        end_fill_type="NOTHING",
    )
    beam = bpy.context.active_object
    beam.name = name

    origin_vec = t2b(origin_three)
    dir_vec = t2b(direction_three).normalized()
    beam.location = origin_vec + dir_vec * (length * 0.5)
    beam.rotation_mode = "QUATERNION"
    beam.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(dir_vec)

    for poly in beam.data.polygons:
        poly.use_smooth = True

    beam.data.materials.append(
        make_alpha_beam_material(f"{name}_Mat", color, strength, max_alpha, fade_power)
    )
    beam.visible_shadow = False
    beam.visible_diffuse = False
    beam.visible_glossy = False
    beam.visible_transmission = False
    return beam


def export_clean_glb(ruby_obj: bpy.types.Object) -> None:
    """Export the clean, centered, un-tilted ruby mesh to public/assets/ruby.glb."""
    bpy.ops.object.select_all(action="DESELECT")
    ruby_obj.select_set(True)
    bpy.context.view_layer.objects.active = ruby_obj

    glb_path = ASSETS_DIR / "ruby.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb_path),
        export_format="GLB",
        use_selection=True,
        export_materials="NONE",
        export_normals=True,
        export_texcoords=False,
        export_apply=True,
    )
    print(f"Exported GLB: {glb_path} ({glb_path.stat().st_size} bytes)")


def add_area_light(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    energy: float,
    size: float,
    size_y: float,
    color: tuple[float, float, float],
) -> bpy.types.Object:
    light_data = bpy.data.lights.new(name=name, type="AREA")
    light_data.shape = "RECTANGLE"
    light_data.energy = energy
    light_data.size = size
    light_data.size_y = size_y
    light_data.color = color
    light_obj = bpy.data.objects.new(name, light_data)
    bpy.context.collection.objects.link(light_obj)
    light_obj.location = location
    direction = Vector(target) - Vector(location)
    light_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return light_obj


def setup_world_environment() -> None:
    """Studio reflection dome visible only to the ruby, with clean dark backdrop for OG card."""
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (680, 0)

    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (180, 260)

    # Camera background (used only when film_transparent is False, i.e., og-card.png)
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.location = (200, 60)
    bg_cam.inputs["Color"].default_value = (0.008, 0.006, 0.012, 1.0)
    bg_cam.inputs["Strength"].default_value = 1.0

    # High-contrast crimson & crisp white studio light-box cards for jewel reflections
    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-580, -160)

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.location = (-360, -160)
    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = 2.6
    wave.inputs["Distortion"].default_value = 0.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-120, -160)
    ramp.color_ramp.elements[0].position = 0.08
    ramp.color_ramp.elements[0].color = (0.04, 0.004, 0.012, 1.0)
    e1 = ramp.color_ramp.elements.new(0.46)
    e1.color = (0.48, 0.02, 0.08, 1.0)
    e2 = ramp.color_ramp.elements.new(0.78)
    e2.color = (0.98, 0.14, 0.26, 1.0)
    ramp.color_ramp.elements[-1].position = 0.94
    ramp.color_ramp.elements[-1].color = (1.0, 0.95, 0.97, 1.0)

    bg_refl = nt.nodes.new("ShaderNodeBackground")
    bg_refl.location = (200, -160)
    bg_refl.inputs["Strength"].default_value = 2.5

    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (460, 40)

    nt.links.new(tex.outputs["Generated"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg_refl.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg_refl.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def apply_three_matched_pose(ruby_obj: bpy.types.Object) -> None:
    """Apply exact Blender Z-up rotation equivalent to Three.js R_x(tiltX) * R_z(tiltZ) * R_y(spinY)."""
    # Under P: (x, y, z)_three -> (x, -z, y)_blender:
    # R_x(a) -> R_x(a), R_z(b) -> R_y(-b), R_y(c) -> R_z(c)
    rx = Matrix.Rotation(math.radians(RUBY_TILT_X_DEG), 4, "X")
    ry = Matrix.Rotation(math.radians(-RUBY_TILT_Z_DEG), 4, "Y")
    rz = Matrix.Rotation(math.radians(RUBY_INITIAL_SPIN_Y_DEG), 4, "Z")
    mat = rx @ ry @ rz
    ruby_obj.rotation_mode = "QUATERNION"
    ruby_obj.rotation_quaternion = mat.to_quaternion()


def setup_studio_scene(ruby_obj: bpy.types.Object) -> bpy.types.Object:
    """Set up 1:1 studio lighting, logo-matched ruby pose, single wide beam, and rainbow dispersion."""
    ruby_obj.data.materials.append(make_ruby_material())
    apply_three_matched_pose(ruby_obj)
    setup_world_environment()

    # Jewelers' studio lights matching Three.js light directions (zero floor disc, zero cosmos)
    add_area_light("KeyStrip", (-4.0, -3.4, 3.6), (0.0, 0.0, 0.05), energy=240.0, size=0.5, size_y=3.2, color=(1.0, 0.96, 0.98))
    add_area_light("RubyCoreBack", (0.8, 3.8, 1.5), (0.0, 0.0, 0.0), energy=360.0, size=2.4, size_y=2.0, color=(1.0, 0.10, 0.22))
    add_area_light("RightRimStrip", (3.8, -2.0, 2.5), (0.0, 0.0, 0.0), energy=200.0, size=0.45, size_y=3.0, color=(1.0, 0.78, 0.85))
    add_area_light("PavilionFill", (0.2, -1.6, -2.4), (0.0, 0.0, -0.25), energy=90.0, size=1.6, size_y=1.4, color=(1.0, 0.14, 0.26))

    # Single wide incoming white light beam entering from upper-left
    add_beam_three(
        "IncomingBeamCore",
        INCOMING_CORE["origin"],
        INCOMING_CORE["direction"],
        INCOMING_CORE["length"],
        INCOMING_CORE["r_start"],
        INCOMING_CORE["r_end"],
        INCOMING_CORE["color"],
        INCOMING_CORE["strength"],
        INCOMING_CORE["alpha"],
        fade_power=3.0,
    )
    add_beam_three(
        "IncomingBeamHalo",
        INCOMING_HALO["origin"],
        INCOMING_HALO["direction"],
        INCOMING_HALO["length"],
        INCOMING_HALO["r_start"],
        INCOMING_HALO["r_end"],
        INCOMING_HALO["color"],
        INCOMING_HALO["strength"],
        INCOMING_HALO["alpha"],
        fade_power=2.4,
    )

    # Rainbow spectral dispersion rays fanning out to the right
    for name, orig, direc, length, r0, r1, col, strength, alpha in RAINBOW_BEAMS:
        add_beam_three(name, orig, direc, length, r0, r1, col, strength, alpha, fade_power=3.2)

    # Exact 1:1 camera matching Three.js PerspectiveCamera(34, 1, 0.1, 30)
    cam_data = bpy.data.cameras.new("StudioCamera")
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 36.0
    cam_data.lens = (cam_data.sensor_height * 0.5) / math.tan(math.radians(CAMERA_FOV_DEG * 0.5))
    cam_obj = bpy.data.objects.new("StudioCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = t2b(CAMERA_POS_THREE)
    look = t2b(CAMERA_TARGET_THREE) - cam_obj.location
    cam_obj.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj
    return cam_obj


def configure_cycles(width: int, height: int, transparent: bool, samples: int = 64) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 24
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass


def render_outputs(cam_obj: bpy.types.Object) -> None:
    scene = bpy.context.scene

    # 1. Square hero fallback still with transparent alpha (1:1 match with Three.js canvas)
    configure_cycles(1024, 1024, transparent=True, samples=64)
    png_path = ASSETS_DIR / "ruby-still.png"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(png_path)
    bpy.ops.render.render(write_still=True)

    webp_path = ASSETS_DIR / "ruby-still.webp"
    img = bpy.data.images.load(str(png_path))
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 92
    img.save_render(str(webp_path), scene=scene)
    bpy.data.images.remove(img)
    print(f"Rendered stills: {png_path.name} ({png_path.stat().st_size} B), {webp_path.name} ({webp_path.stat().st_size} B)")

    # 2. 1200x630 Open Graph preview card (opaque dark obsidian backdrop)
    configure_cycles(1200, 630, transparent=False, samples=56)
    cam_data = cam_obj.data
    cam_data.lens = (cam_data.sensor_height * 0.5) / math.tan(math.radians(38.0 * 0.5))
    og_path = ASSETS_DIR / "og-card.png"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(og_path)
    bpy.ops.render.render(write_still=True)
    print(f"Rendered OG card: {og_path.name} ({og_path.stat().st_size} B)")


def main() -> None:
    clear_scene()
    ruby_obj = build_cut_ruby_mesh()
    export_clean_glb(ruby_obj)
    cam_obj = setup_studio_scene(ruby_obj)
    render_outputs(cam_obj)


if __name__ == "__main__":
    main()
