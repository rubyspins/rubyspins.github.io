"""Generate the original Ruby Spins 3D cut ruby (GLB) and studio still renders.

Run headlessly with:
    blender --background --python scripts/blender/build_ruby.py
"""

from __future__ import annotations

import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector


ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = ROOT / "public" / "assets"
ASSETS_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_cut_ruby_mesh(name: str = "CutRuby") -> bpy.types.Object:
    """Build a precision 57-facet brilliant-cut ruby (table, crown, girdle, pavilion, culet)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()

    n = 8
    r_table = 0.56
    z_table = 0.35

    r_star = 0.80
    z_star = 0.20

    r_girdle = 1.00
    z_girdle_top = 0.032
    z_girdle_bot = -0.032

    r_pav_mid = 0.26
    z_pav_mid = -0.64

    z_culet = -0.84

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

    # 1. Table octagon
    bm.faces.new(table_verts)

    # 2. Crown facets: star triangles, bezel kites, upper girdle facets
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

    # 3. Faceted 16-sided girdle band
    for m in range(2 * n):
        mn = (m + 1) % (2 * n)
        bm.faces.new((girdle_top[m], girdle_top[mn], girdle_bot[mn], girdle_bot[m]))

    # 4. Pavilion facets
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

    # Balance center of mass vertically
    for v in bm.verts:
        v.co.z += 0.14

    bm.to_mesh(mesh)
    bm.free()

    for poly in mesh.polygons:
        poly.use_smooth = False

    mesh.update()
    return obj


def make_ruby_material() -> bpy.types.Material:
    """Physically-based corundum ruby (IOR 1.77) with luminous pigeon-blood internal depth."""
    mat = bpy.data.materials.new("RubyCorundum")
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (560, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (200, 140)
    bsdf.inputs["Base Color"].default_value = (0.98, 0.10, 0.22, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.025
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
        bsdf.inputs["Specular IOR Level"].default_value = 0.9

    vol_abs = nt.nodes.new("ShaderNodeVolumeAbsorption")
    vol_abs.location = (200, -160)
    vol_abs.inputs["Color"].default_value = (0.80, 0.016, 0.075, 1.0)
    vol_abs.inputs["Density"].default_value = 1.65

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    nt.links.new(vol_abs.outputs["Volume"], out.inputs["Volume"])
    return mat


def make_additive_beam_material(
    name: str,
    color: tuple[float, float, float],
    strength: float,
    fade_power: float = 4.2,
) -> bpy.types.Material:
    """True additive optical shaft: pure transparent + soft Gaussian axial & edge emission."""
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (760, 0)

    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-600, 120)

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-400, 140)

    # Smooth axial fade: 0 at origin tip -> peaks quickly -> fades smoothly to 0 at far end
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-160, 180)
    ramp.color_ramp.interpolation = "B_SPLINE"
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e1 = ramp.color_ramp.elements.new(0.14)
    e1.color = (1.0, 1.0, 1.0, 1.0)
    e2 = ramp.color_ramp.elements.new(0.55)
    e2.color = (0.28, 0.28, 0.28, 1.0)
    ramp.color_ramp.elements[-1].position = 1.0
    ramp.color_ramp.elements[-1].color = (0.0, 0.0, 0.0, 1.0)

    # Soft Gaussian cross-section using Layer Weight (Facing -> 1 at center, 0 at silhouette)
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.location = (-400, -140)
    lw.inputs["Blend"].default_value = 0.5

    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.location = (-180, -140)
    inv.inputs[0].default_value = 1.0

    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.location = (20, -140)
    pw.inputs[1].default_value = fade_power

    mul_profile = nt.nodes.new("ShaderNodeMath")
    mul_profile.operation = "MULTIPLY"
    mul_profile.location = (220, 40)

    mul_strength = nt.nodes.new("ShaderNodeMath")
    mul_strength.operation = "MULTIPLY"
    mul_strength.location = (380, 40)
    mul_strength.inputs[1].default_value = strength

    emit = nt.nodes.new("ShaderNodeEmission")
    emit.location = (540, -60)
    emit.inputs["Color"].default_value = (*color, 1.0)

    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (540, 140)

    add_shader = nt.nodes.new("ShaderNodeAddShader")
    add_shader.location = (720, 40)
    out.location = (920, 40)

    nt.links.new(tex.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(lw.outputs["Facing"], inv.inputs[1])
    nt.links.new(inv.outputs["Value"], pw.inputs[0])
    nt.links.new(ramp.outputs["Color"], mul_profile.inputs[0])
    nt.links.new(pw.outputs["Value"], mul_profile.inputs[1])
    nt.links.new(mul_profile.outputs["Value"], mul_strength.inputs[0])
    nt.links.new(mul_strength.outputs["Value"], emit.inputs["Strength"])
    nt.links.new(transp.outputs["BSDF"], add_shader.inputs[0])
    nt.links.new(emit.outputs["Emission"], add_shader.inputs[1])
    nt.links.new(add_shader.outputs["Shader"], out.inputs["Surface"])
    return mat


def add_beam(
    name: str,
    origin: tuple[float, float, float],
    direction: tuple[float, float, float],
    length: float,
    radius_start: float,
    radius_end: float,
    color: tuple[float, float, float],
    strength: float,
    fade_power: float = 4.2,
) -> bpy.types.Object:
    """Create a tapered additive light ray aligned from origin along direction."""
    bpy.ops.mesh.primitive_cone_add(
        vertices=48,
        radius1=radius_start,
        radius2=radius_end,
        depth=length,
        end_fill_type="NOTHING",
    )
    beam = bpy.context.active_object
    beam.name = name

    dir_vec = Vector(direction).normalized()
    origin_vec = Vector(origin)
    beam.location = origin_vec + dir_vec * (length * 0.5)
    beam.rotation_mode = "QUATERNION"
    beam.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(dir_vec)

    for poly in beam.data.polygons:
        poly.use_smooth = True

    beam.data.materials.append(make_additive_beam_material(f"{name}_Mat", color, strength, fade_power))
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
    """Studio dome visible only to reflections/refraction while camera sees pure obsidian."""
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    out.location = (680, 0)

    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (180, 260)

    # Camera background: deep velvet obsidian matching the web page hero
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.location = (200, 60)
    bg_cam.inputs["Color"].default_value = (0.008, 0.005, 0.013, 1.0)
    bg_cam.inputs["Strength"].default_value = 1.0

    # Reflection/refraction studio gradient: rich crimson/rose studio cards so every facet pops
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
    ramp.color_ramp.elements[0].color = (0.04, 0.005, 0.015, 1.0)
    e1 = ramp.color_ramp.elements.new(0.45)
    e1.color = (0.42, 0.02, 0.08, 1.0)
    e2 = ramp.color_ramp.elements.new(0.78)
    e2.color = (0.95, 0.16, 0.28, 1.0)
    ramp.color_ramp.elements[-1].position = 0.94
    ramp.color_ramp.elements[-1].color = (1.0, 0.92, 0.95, 1.0)

    bg_refl = nt.nodes.new("ShaderNodeBackground")
    bg_refl.location = (200, -160)
    bg_refl.inputs["Strength"].default_value = 2.4

    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.location = (460, 40)

    nt.links.new(tex.outputs["Generated"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg_refl.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
    nt.links.new(bg_refl.outputs["Background"], mix.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])


def setup_studio_scene(ruby_obj: bpy.types.Object) -> bpy.types.Object:
    """Set up studio lighting, tilted ruby pose, incoming beam, and multi-directional refracted rays."""
    ruby_obj.data.materials.append(make_ruby_material())

    # Graceful 3/4 tilted axis showing table, crown facets, girdle, and pavilion
    ruby_obj.rotation_euler = Euler((math.radians(16.0), math.radians(-18.0), math.radians(22.0)), "XYZ")

    setup_world_environment()

    # Soft radial grounding shadow/caustic disc (fades seamlessly into the obsidian backdrop, zero horizon line)
    bpy.ops.mesh.primitive_plane_add(size=5.6, location=(0.0, 0.0, -1.28))
    floor = bpy.context.active_object
    floor.name = "StudioFloor"
    fmat = bpy.data.materials.new("ObsidianFloor")
    fnt = fmat.node_tree
    fnt.nodes.clear()
    fout = fnt.nodes.new("ShaderNodeOutputMaterial")
    fout.location = (700, 0)
    ftex = fnt.nodes.new("ShaderNodeTexCoord")
    ftex.location = (-520, 120)
    fmap = fnt.nodes.new("ShaderNodeMapping")
    fmap.location = (-320, 120)
    fmap.inputs["Location"].default_value = (-0.5, -0.5, 0.0)
    fmap.inputs["Scale"].default_value = (2.2, 2.2, 1.0)
    fgrad = fnt.nodes.new("ShaderNodeTexGradient")
    fgrad.gradient_type = "QUADRATIC_SPHERE"
    fgrad.location = (-100, 120)
    ftrans = fnt.nodes.new("ShaderNodeBsdfTransparent")
    ftrans.location = (180, 160)
    fbsdf = fnt.nodes.new("ShaderNodeBsdfPrincipled")
    fbsdf.location = (180, -80)
    fbsdf.inputs["Base Color"].default_value = (0.012, 0.005, 0.015, 1.0)
    fbsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in fbsdf.inputs:
        fbsdf.inputs["Specular IOR Level"].default_value = 0.06
    fmix = fnt.nodes.new("ShaderNodeMixShader")
    fmix.location = (480, 40)
    fnt.links.new(ftex.outputs["Generated"], fmap.inputs["Vector"])
    fnt.links.new(fmap.outputs["Vector"], fgrad.inputs["Vector"])
    fnt.links.new(fgrad.outputs["Fac"], fmix.inputs["Fac"])
    fnt.links.new(ftrans.outputs["BSDF"], fmix.inputs[1])
    fnt.links.new(fbsdf.outputs["BSDF"], fmix.inputs[2])
    fnt.links.new(fmix.outputs["Shader"], fout.inputs["Surface"])
    floor.data.materials.append(fmat)

    # Jewelers' light strips (narrow rectangles for crisp facet highlights, never washing out a whole face)
    add_area_light("KeyStrip", (-4.2, -3.2, 3.8), (0.0, 0.0, 0.05), energy=210.0, size=0.45, size_y=3.2, color=(1.0, 0.95, 0.97))
    add_area_light("RubyCoreBack", (0.8, 3.8, 1.6), (0.0, 0.0, 0.0), energy=320.0, size=2.4, size_y=2.0, color=(1.0, 0.10, 0.22))
    add_area_light("RightRimStrip", (3.8, -1.8, 2.8), (0.0, 0.0, 0.0), energy=190.0, size=0.4, size_y=3.0, color=(1.0, 0.72, 0.80))
    add_area_light("PavilionUnderGlow", (-0.3, 0.6, -1.12), (0.0, 0.0, -0.15), energy=42.0, size=1.2, size_y=1.2, color=(1.0, 0.06, 0.18))

    # Incoming focused white-rose light shaft entering from upper-left and striking the crown
    add_beam(
        "IncomingBeamCore",
        origin=(-0.18, 0.02, 0.28),
        direction=(-0.78, -0.12, 0.62),
        length=4.4,
        radius_start=0.05,
        radius_end=0.20,
        color=(1.0, 0.96, 0.98),
        strength=1.35,
        fade_power=5.2,
    )
    add_beam(
        "IncomingBeamHalo",
        origin=(-0.18, 0.02, 0.28),
        direction=(-0.78, -0.12, 0.62),
        length=4.2,
        radius_start=0.13,
        radius_end=0.48,
        color=(1.0, 0.62, 0.74),
        strength=0.35,
        fade_power=3.6,
    )

    # Multi-directional refracted & reflected dispersion rays fanning outward from the ruby (clear of floor)
    exit_rays = [
        ((0.10, 0.06, 0.18), (0.84, 0.18, 0.48), 4.2, 0.06, 0.38, (1.0, 0.14, 0.32), 0.90),
        ((0.18, 0.04, 0.02), (0.98, 0.08, -0.02), 4.4, 0.06, 0.40, (0.96, 0.05, 0.20), 0.92),
        ((0.12, 0.08, -0.14), (0.88, 0.14, -0.26), 3.8, 0.055, 0.34, (1.0, 0.32, 0.22), 0.72),
        ((-0.08, 0.06, -0.18), (-0.86, 0.14, -0.28), 3.6, 0.055, 0.34, (0.94, 0.06, 0.26), 0.75),
        ((-0.20, 0.08, -0.02), (-0.98, 0.16, -0.04), 3.7, 0.055, 0.32, (0.88, 0.12, 0.44), 0.68),
        ((0.02, 0.06, 0.24), (0.34, 0.12, 0.93), 3.7, 0.045, 0.28, (1.0, 0.90, 0.94), 0.85),
        ((0.14, 0.04, 0.20), (0.64, -0.06, 0.76), 3.8, 0.045, 0.30, (1.0, 0.40, 0.54), 0.74),
    ]
    for idx, (orig, direc, length, r0, r1, col, strength) in enumerate(exit_rays):
        add_beam(f"RefractedRay_{idx}", orig, direc, length, r0, r1, col, strength, fade_power=4.4)

    # Studio camera: elevated 3/4 view showing table, crown, girdle, and pavilion cleanly
    cam_data = bpy.data.cameras.new("StudioCamera")
    cam_data.lens = 54.0
    cam_obj = bpy.data.objects.new("StudioCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = (0.0, -5.15, 1.48)
    look = Vector((0.0, 0.0, -0.02)) - cam_obj.location
    cam_obj.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj
    return cam_obj


def configure_cycles(width: int, height: int, samples: int = 64) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 6
    scene.cycles.transmission_bounces = 12
    scene.cycles.transparent_max_bounces = 16
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass


def render_outputs(cam_obj: bpy.types.Object) -> None:
    scene = bpy.context.scene

    # 1. Square hero still (PNG + WebP)
    configure_cycles(1024, 1024, samples=64)
    png_path = ASSETS_DIR / "ruby-still.png"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.filepath = str(png_path)
    bpy.ops.render.render(write_still=True)

    webp_path = ASSETS_DIR / "ruby-still.webp"
    img = bpy.data.images.load(str(png_path))
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 90
    img.save_render(str(webp_path), scene=scene)
    bpy.data.images.remove(img)
    print(f"Rendered stills: {png_path.name} ({png_path.stat().st_size} B), {webp_path.name} ({webp_path.stat().st_size} B)")

    # 2. 1200x630 Open Graph preview card
    configure_cycles(1200, 630, samples=56)
    cam_obj.data.lens = 45.0
    cam_obj.location = (0.0, -5.25, 1.45)
    og_path = ASSETS_DIR / "og-card.png"
    scene.render.image_settings.file_format = "PNG"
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
