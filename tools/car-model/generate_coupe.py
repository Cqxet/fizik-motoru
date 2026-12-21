"""
Genel 2 kapılı coupe gövdesi ve değiştirilebilir parçalar (Aşama 10).

Blender'ı modül olarak (PyPI `bpy`) kullanarak modeli baştan, betikle üretir
ve GLB olarak yazar. Hiçbir dış model veya doku kullanılmaz; çıktı bu
deponun parçasıdır.

Ölçüler BMW E46 M3 Coupé'nin BMW verisinden gelir (uzunluk 4492, genişlik
1780, yükseklik 1372, dingil mesafesi 2731, iz 1508/1525 mm). Gövde biçimi
GENELDİR: marka amblemi, ızgara ya da tescilli tasarım öğesi taşımaz; bir
E46'nın kopyası değildir, yalnızca oranları benzerdir.

Koordinatlar: Blender'da fizik referans çerçevesiyle aynı (ISO 8855: x ileri,
y sola, z yukarı; orijin arka aks altında zeminde, tasarım sürüş
yüksekliğinde). glTF dışa aktarıcısı +Y yukarı dönüşümünü (x, y, z) →
(x, z, −y) yapar; bu, game-client'taki ADR-008 eşlemesiyle aynıdır.

Düğümler (adlar packages/game-client/src/garage/model-contract.ts ile sözleşmedir):
  body (boya, cam ve trim malzemeleri), interior, lights-front, lights-rear, mirrors, wheel-liners
  tire, rim-stock, rim-forged, brake-disc, caliper   (birim boyutta: dış yarıçap 1, genişlik 1, eksen y)
  rear-wing, front-splitter, roll-cage, seat-stock-left, seat-stock-right, seat-bucket-left

Kullanım:
  python3 -m venv .venv && .venv/bin/pip install bpy
  .venv/bin/python tools/car-model/generate_coupe.py packages/game-client/public/models/generic-coupe.glb
"""
import math
import sys

import bpy  # bmesh ve mathutils bpy yüklendikten sonra kullanılabilir
import bmesh
from mathutils import Matrix, Vector

# ---------------------------------------------------------------- ölçüler (m)
WHEELBASE = 2.731
X_FRONT = 3.530          # ön tampon ucu (ön çıkıntı ≈ 0.80 m)
X_REAR = -0.961          # arka tampon ucu (toplam uzunluk 4.491 m)
HALF_WIDTH = 1.780 / 2
HEIGHT = 1.372
TRACK_F, TRACK_R = 1.508, 1.525
TIRE_R = 0.330
STATIONS = 64


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def piecewise(points, x):
    if x <= points[0][0]:
        return points[0][1]
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        if x <= x1:
            t = (x - x0) / (x1 - x0)
            # kosinüs ara değer: türev sürekli ve tepe yumuşak
            t = 0.5 - 0.5 * math.cos(math.pi * t)
            return lerp(y0, y1, t)
    return points[-1][1]


# Yan görünüş üst çizgisi (tampon, bagaj, arka cam, tavan, ön cam, kaput)
TOP = [(X_REAR, 0.66), (-0.93, 0.93), (-0.62, 0.99), (-0.32, 1.02), (0.10, 1.355), (0.45, HEIGHT), (0.95, HEIGHT),
       (1.20, 1.335), (1.74, 0.975), (2.55, 0.870), (3.25, 0.765), (3.47, 0.70), (X_FRONT, 0.64)]
# Alt çizgi (yerden yükseklik): tampon altları yüksek, ortada 0.13 m
BOTTOM = [(X_REAR, 0.30), (-0.80, 0.20), (-0.35, 0.14), (2.95, 0.14), (3.38, 0.17), (X_FRONT, 0.21)]
REAR_GLASS = (-0.30, 0.09)
WINDSHIELD = (1.22, 1.72)
# Kesit noktalarının adları (yarım kesit, alttan yukarı); malzeme ataması bu adlarla.
HALF = ['bottom', 'floor', 'sill', 'lower', 'crease', 'crease2', 'belt', 'shoulder', 'window', 'roofEdge', 'roof']
IDX = {n: i for i, n in enumerate(HALF)}


def cabin_factor(x):
    return smoothstep(-0.42, -0.22, x) * (1 - smoothstep(1.66, 1.86, x))


def belt_half_width(x):
    w = HALF_WIDTH - 0.005
    w -= 0.16 * max(0.0, (x - 2.85) / (X_FRONT - 2.85)) ** 2.2
    w -= 0.10 * max(0.0, (-0.40 - x) / (-0.40 - X_REAR)) ** 2.2
    return w


def section(x):
    """Yarım kesit noktaları (y ≥ 0), alttan yukarı, HALF sırasıyla (y, z)."""
    top = piecewise(TOP, x)
    g = piecewise(BOTTOM, x)
    c = cabin_factor(x)
    wb = belt_half_width(x)
    belt = lerp(top - 0.05, min(0.985, top - 0.03), c)
    crease = min(0.80, belt - 0.10)        # omuz çizgisi (keskin: iki yakın nokta)
    wr = 0.62
    pts_h = [(wb - 0.06, top - 0.02), (wb - 0.20, top), (wb * 0.5, top + 0.012), (0.0, top + 0.016)]
    pts_c = [(wb - 0.075, belt + 0.035), (wr + 0.02, top - 0.065), (wr - 0.16, top - 0.004), (0.0, top)]
    upper = [(lerp(a[0], b[0], c), lerp(a[1], b[1], c)) for a, b in zip(pts_h, pts_c)]
    lower = min(0.42, crease - 0.12)
    return [(0.0, g), (wb - 0.12, g), (wb - 0.035, g + 0.10), (wb - 0.012, lower), (wb, crease), (wb - 0.006, crease + 0.02),
            (wb - 0.02, belt)] + upper


def material(name, color, metallic=0.0, roughness=0.5, alpha=1.0, emission=None, double_sided=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    m.use_backface_culling = not double_sided
    return m


def new_object(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    return ob


def apply_modifiers(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    for mod in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def shade_smooth(ob, angle_deg=40):
    for p in ob.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    try:
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle_deg))
        apply_modifiers(ob)
    except Exception:  # eski sürümlerde operatör yok: düz yumuşak gölgeleme yeter
        pass


# ------------------------------------------------------------------ gövde
def build_body(M):
    bm = bmesh.new()
    inner = [lerp(X_REAR + 0.03, X_FRONT - 0.03, i / (STATIONS - 1)) for i in range(STATIONS)]
    # Uçlarda destek halkaları: alt bölümlemenin ön ve arka yüzü kabarcık gibi yuvarlamasını önler.
    xs = [X_REAR, X_REAR + 0.012] + inner + [X_FRONT - 0.012, X_FRONT]
    rings = []
    for k, x in enumerate(xs):
        half = section(x)
        if k in (0, len(xs) - 1):  # uç yüz biraz içeride: hafif bombeli tampon yüzü
            half = [(y * 0.93, lerp(z, 0.5 * (half[0][1] + half[-1][1]), 0.06)) for (y, z) in half]
        left = [(x, y, z) for (y, z) in half]
        right = [(x, -y, z) for (y, z) in reversed(half[1:-1])]
        rings.append([bm.verts.new(v) for v in left + right])
    n = len(rings[0])
    H = len(HALF)

    def seg_name(s):
        # s: halkada (s, s+1) kenarı; sol yarı 0..H-2, sağ yarı simetrik
        k = s if s < H - 1 else (n - 1 - s)
        return HALF[k], HALF[k + 1]
    # Malzeme yuvaları: 0 boya, 1 cam, 2 alt/siyah
    for k in range(len(xs) - 1):
        xm = 0.5 * (xs[k] + xs[k + 1])
        c = cabin_factor(xm)
        glass_ends = WINDSHIELD[0] < xm < WINDSHIELD[1] or REAR_GLASS[0] < xm < REAR_GLASS[1]
        for s in range(n):
            a, b = rings[k][s], rings[k][(s + 1) % n]
            d, e = rings[k + 1][s], rings[k + 1][(s + 1) % n]
            f = bm.faces.new((a, d, e, b))
            lo, hi = seg_name(s)
            mat = 0
            if lo == 'bottom' or hi == 'bottom':
                mat = 2
            elif lo == 'shoulder' and ((c > 0.6 and -0.25 < xm < 1.68) or glass_ends):
                mat = 1   # yan camlar
            elif lo in ('window', 'roofEdge') and glass_ends:
                mat = 1   # ön ve arka cam
            f.material_index = mat
    # Uç kapaklar
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(list(reversed(ring)) if flip else ring)
        f.material_index = 0
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_object('body', bm, [M['paint'], M['glass'], M['trim']])
    sub = ob.modifiers.new('subd', 'SUBSURF')
    sub.levels = 2
    sub.render_levels = 2
    apply_modifiers(ob)
    # Tekerlek kemerleri: dış yüzeyden silindir çıkarılır.
    for xa, track in ((WHEELBASE, TRACK_F), (0.0, TRACK_R)):
        for side in (1, -1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=TIRE_R + 0.045, depth=0.42,
                                                location=(xa, side * (HALF_WIDTH - 0.05), TIRE_R + 0.01),
                                                rotation=(math.pi / 2, 0, 0))
            cutter = bpy.context.active_object
            mod = ob.modifiers.new('arch', 'BOOLEAN')
            mod.operation = 'DIFFERENCE'
            mod.solver = 'EXACT'
            mod.object = cutter
            apply_modifiers(ob)
            bpy.data.objects.remove(cutter, do_unlink=True)
    shade_smooth(ob, 35)
    return ob


def build_wheel_liners(M):
    bm = bmesh.new()
    for xa, track in ((WHEELBASE, TRACK_F), (0.0, TRACK_R)):
        for side in (1, -1):
            r = TIRE_R + 0.05
            y0, y1 = side * (HALF_WIDTH - 0.33), side * (HALF_WIDTH - 0.02)
            ring0, ring1 = [], []
            for i in range(24):
                a = math.pi * i / 23  # üst yarım daire
                xx, zz = xa + r * math.cos(a), TIRE_R + 0.01 + r * math.sin(a)
                ring0.append(bm.verts.new((xx, y0, zz)))
                ring1.append(bm.verts.new((xx, y1, zz)))
            for i in range(23):
                bm.faces.new((ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]))
            bm.faces.new(ring0)  # iç kapak
    return new_object('wheel-liners', bm, [M['liner']])


def box(bm, cx, cy, cz, lx, ly, lz):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(lx, ly, lz), verts=r['verts'])
    bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=r['verts'])
    return r['verts']


def tube(bm, p0, p1, radius=0.02, seg=10):
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    length = d.length
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=radius, radius2=radius, depth=length)
    rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=r['verts'])
    bmesh.ops.translate(bm, vec=(p0 + p1) / 2, verts=r['verts'])


def build_interior(M):
    bm = bmesh.new()
    box(bm, 0.95, 0, 0.20, 2.10, 1.50, 0.04)          # taban
    box(bm, 1.78, 0, 0.78, 0.30, 1.48, 0.28)          # gösterge paneli
    box(bm, 0.30, 0, 0.42, 0.45, 1.20, 0.40)          # arka koltuk minderi
    box(bm, 0.12, 0, 0.72, 0.12, 1.20, 0.50)          # arka koltuk sırtı
    box(bm, -0.25, 0, 0.98, 0.45, 1.20, 0.03)         # arka raf
    return new_object('interior', bm, [M['interior']])


def seat(name, cx, cy, mat, bucket=False):
    bm = bmesh.new()
    if bucket:
        box(bm, cx, cy, 0.30, 0.50, 0.50, 0.08)                     # minder
        box(bm, cx - 0.27, cy, 0.68, 0.10, 0.52, 0.78)              # tek parça sırt
        for s in (1, -1):
            box(bm, cx - 0.12, cy + s * 0.25, 0.50, 0.42, 0.05, 0.42)  # yan destekler
    else:
        box(bm, cx, cy, 0.34, 0.52, 0.52, 0.14)
        box(bm, cx - 0.28, cy, 0.70, 0.12, 0.50, 0.62)
        box(bm, cx - 0.30, cy, 1.10, 0.10, 0.28, 0.18)              # başlık
    ob = new_object(name, bm, [mat])
    bev = ob.modifiers.new('bevel', 'BEVEL')
    bev.width = 0.02
    bev.segments = 2
    apply_modifiers(ob)
    return ob


def build_roll_cage(M):
    bm = bmesh.new()
    hx, top, low = 0.72, 1.25, 0.24
    yl = 0.62
    for s in (1, -1):
        tube(bm, (hx, s * yl, low), (hx, s * (yl - 0.06), top - 0.06))    # ana çember ayakları
        tube(bm, (hx, s * (yl - 0.06), top - 0.06), (hx, s * 0.40, top))
        tube(bm, (hx, s * (yl - 0.06), top - 0.10), (-0.45, s * 0.55, 0.52))  # arka destekler
        tube(bm, (hx, s * yl, 0.55), (1.55, s * 0.66, 0.40))             # kapı borusu
    tube(bm, (hx, 0.40, top), (hx, -0.40, top))
    tube(bm, (hx, 0.60, low + 0.05), (hx, -0.56, top - 0.08))           # çapraz
    return new_object('roll-cage', bm, [M['cage']])


def build_wing(M):
    bm = bmesh.new()
    x, z = -0.85, 1.15
    box(bm, x, 0, z, 0.28, 1.40, 0.028)                 # ana profil
    box(bm, x + 0.02, 0, z + 0.05, 0.12, 1.40, 0.012)   # gurney/flap
    for s in (1, -1):
        box(bm, x, s * 0.71, z + 0.02, 0.32, 0.012, 0.16)  # uç plakaları
        box(bm, x + 0.02, s * 0.45, z - 0.10, 0.05, 0.012, 0.22)  # ayaklar (bagaj kapağına)
    ob = new_object('rear-wing', bm, [M['carbon']])
    return ob


def build_splitter(M):
    bm = bmesh.new()
    box(bm, 3.45, 0, 0.12, 0.22, 1.50, 0.016)
    for s in (1, -1):
        box(bm, 3.40, s * 0.52, 0.16, 0.06, 0.01, 0.07)  # bağlantı ayakları
    return new_object('front-splitter', bm, [M['carbon']])


def build_lights(M):
    bm = bmesh.new()
    for s in (1, -1):
        box(bm, 3.47, s * 0.52, 0.58, 0.14, 0.28, 0.07)
    front = new_object('lights-front', bm, [M['light-front']])
    bm = bmesh.new()
    for s in (1, -1):
        box(bm, -0.90, s * 0.58, 0.86, 0.10, 0.32, 0.09)
    rear = new_object('lights-rear', bm, [M['light-rear']])
    bm = bmesh.new()
    box(bm, 3.49, 0, 0.34, 0.08, 1.00, 0.11)            # alt hava girişi (genel)
    for s in (1, -1):
        box(bm, 1.64, s * 0.95, 1.02, 0.15, 0.09, 0.085)  # aynalar
        box(bm, 1.66, s * 0.88, 1.00, 0.05, 0.08, 0.03)   # ayna kolu
    trim = new_object('mirrors', bm, [M['trim']])
    for ob in (front, rear, trim):
        bev = ob.modifiers.new('bevel', 'BEVEL')
        bev.width = 0.012
        bev.segments = 2
        apply_modifiers(ob)


# ------------------------------------------------------------------ tekerlek
def lathe(bm, profile, seg=48):
    """(r, y) profilini y ekseni etrafında döndürür; açık halka yüzeyi."""
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rings.append([bm.verts.new((r * math.cos(a), y, r * math.sin(a))) for (r, y) in profile])
    for i in range(seg):
        r0, r1 = rings[i], rings[(i + 1) % seg]
        for k in range(len(profile) - 1):
            bm.faces.new((r0[k], r1[k], r1[k + 1], r0[k + 1]))


def build_tire(M):
    bm = bmesh.new()
    ri = 0.69
    prof = [(ri, -0.46), (0.80, -0.50), (0.93, -0.49), (0.985, -0.44), (1.0, -0.33), (1.0, 0.33), (0.985, 0.44),
            (0.93, 0.49), (0.80, 0.50), (ri, 0.46)]
    lathe(bm, prof, 64)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_object('tire', bm, [M['rubber']])
    shade_smooth(ob, 50)
    return ob


def build_rim(name, spokes, mat, spoke_w):
    bm = bmesh.new()
    lathe(bm, [(0.69, -0.45), (0.66, -0.40), (0.66, 0.40), (0.69, 0.45)], 48)   # jant yatağı
    # yüz: göbek + kollar, dış (y > 0) tarafta
    yf = 0.36
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.16, radius2=0.14, depth=0.08)
    rot = Vector((0, 0, 1)).rotation_difference(Vector((0, 1, 0))).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=r['verts'])
    bmesh.ops.translate(bm, vec=(0, yf, 0), verts=r['verts'])
    for k in range(spokes):
        a = 2 * math.pi * k / spokes
        v = box(bm, 0.0, yf - 0.02, 0.41, spoke_w, 0.06, 0.52)
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, 'Y'))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_object(name, bm, [mat])
    return ob


def build_brakes(M):
    bm = bmesh.new()
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=0.49, radius2=0.49, depth=0.09)
    rot = Vector((0, 0, 1)).rotation_difference(Vector((0, 1, 0))).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot, verts=r['verts'])
    bmesh.ops.translate(bm, vec=(0, 0.05, 0), verts=r['verts'])
    new_object('brake-disc', bm, [M['disc']])
    bm = bmesh.new()
    box(bm, -0.44, 0.05, 0.12, 0.16, 0.22, 0.36)
    new_object('caliper', bm, [M['caliper']])


def main(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    M = {
        'paint': material('paint', (0.08, 0.20, 0.42), metallic=0.6, roughness=0.32),
        'glass': material('glass', (0.02, 0.03, 0.04), roughness=0.05, alpha=0.35, double_sided=True),
        'trim': material('trim', (0.02, 0.02, 0.02), roughness=0.6),
        'liner': material('liner', (0.01, 0.01, 0.01), roughness=0.9, double_sided=True),
        'interior': material('interior', (0.04, 0.04, 0.045), roughness=0.9),
        'seat': material('seat-fabric', (0.06, 0.06, 0.065), roughness=0.95),
        'bucket': material('seat-bucket', (0.02, 0.02, 0.02), roughness=0.5),
        'cage': material('cage', (0.45, 0.46, 0.48), metallic=0.7, roughness=0.4),
        'carbon': material('carbon', (0.015, 0.015, 0.018), metallic=0.2, roughness=0.25),
        'light-front': material('light-front', (0.85, 0.88, 0.9), roughness=0.1, emission=(0.6, 0.62, 0.65)),
        'light-rear': material('light-rear', (0.55, 0.02, 0.02), roughness=0.2, emission=(0.4, 0.0, 0.0)),
        'rubber': material('rubber', (0.018, 0.018, 0.02), roughness=0.92),
        'rim-stock': material('rim-silver', (0.72, 0.74, 0.76), metallic=0.9, roughness=0.3),
        'rim-forged': material('rim-gunmetal', (0.12, 0.12, 0.13), metallic=0.9, roughness=0.35),
        'disc': material('disc', (0.35, 0.35, 0.36), metallic=0.8, roughness=0.5),
        'caliper': material('caliper', (0.30, 0.31, 0.33), metallic=0.5, roughness=0.5),
    }
    build_body(M)
    build_wheel_liners(M)
    build_interior(M)
    build_lights(M)
    seat('seat-stock-left', 1.20, 0.37, M['seat'])
    seat('seat-stock-right', 1.20, -0.37, M['seat'])
    seat('seat-bucket-left', 1.15, 0.37, M['bucket'], bucket=True)
    build_roll_cage(M)
    build_wing(M)
    build_splitter(M)
    build_tire(M)
    build_rim('rim-stock', 5, M['rim-stock'], 0.11)
    build_rim('rim-forged', 10, M['rim-forged'], 0.05)
    build_brakes(M)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_materials='EXPORT')
    print('yazıldı:', out)


if __name__ == '__main__':
    main(sys.argv[-1])
