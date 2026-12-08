"""Detailed sub-assemblies for Crucio v6 Reference-Aligned Master:
1. Compact running gear & coaxial disc brakes inside all 6 track modules (B01-B04, E01-E02).
2. Deep rounded-hexagonal sponson armor shrouding the middle belt + internally stowed heavy outrigger knee
   & broad twin-claw artillery spade inside E01/E02 (100% exterior-reuse into Siege Mode bay bolsters & legs).
3. Authored 3-position forward crew cabin & turret basket for cutaway/hatch inspection.
"""
import math


def build_running_gear(ctx, p, kind):
    """Populate realistic paired road wheels, suspension arms, dampers, sprocket, idler, and brake."""
    detail = ctx['detail']
    box = ctx['box']
    shell = ctx['shell']
    cylinder = ctx['cylinder']
    ring = ctx['ring']
    side = ctx['side']
    fastener = ctx['fastener']
    hose = ctx['hose']

    middle = (kind == 'middle')
    rear = (kind == 'rear')
    w_scale = 0.68 if middle else 0.78

    d = detail(p, 'open suspension carrier', family='C01')
    carrier_len = 1.36 if middle else (1.28 if rear else 1.38)
    for x in (-0.30 * w_scale, 0.30 * w_scale):
        box(d, (0.055, carrier_len, 0.12), (x, 0.0, -0.05), 'dark')
    for yy in (-0.42 if middle else -0.46, 0.0, 0.42 if middle else 0.46):
        box(d, (0.62 * w_scale, 0.06, 0.10), (0.0, yy, -0.05), 'steel')

    # Inboard swing-chassis trunnion housing (reused as the corner splay pivot in Siege Mode).
    if not middle:
        piv_y = 0.34 if not rear else -0.34
        d = detail(p, 'inboard swing trunnion mount', (0.34, piv_y, 0.08), 'D01')
        shell(d, (0.28, 0.48, 0.34), slot='steel', inset=0.88)
        cylinder(d, 0.13, 0.32, (0.04, 0.0, 0.0), 'dark', 'X', 24)
        ring(d, 0.15, 0.10, 0.08, (0.16, 0.0, 0.0), 'armor', 'X', 24)

    wheel_ys = (-0.40, 0.0, 0.40) if middle else (-0.34, 0.0, 0.34)
    wheel_z = -0.27 if middle else -0.26
    wheel_r = 0.175 if middle else 0.185
    for yy in wheel_ys:
        for x in (-0.23 * w_scale, 0.23 * w_scale):
            d = detail(p, 'paired road wheel rubber tire', (x, yy, wheel_z), 'C05')
            ring(d, wheel_r, 0.132, 0.13, slot='dark', axis='X', n=28)
            d = detail(p, 'paired road wheel rim', (x, yy, wheel_z), 'C05')
            cylinder(d, 0.132, 0.115, slot='armor', axis='X', n=24)
            ring(d, 0.129, 0.085, 0.125, slot='steel', axis='X', n=24)
        d = detail(p, 'road wheel axle', (0.0, yy, wheel_z), 'C06')
        cylinder(d, 0.052, 0.58 * w_scale, slot='steel', axis='X', n=18)
        d = detail(p, 'wheel hub dust cover', (-0.31 * w_scale, yy, wheel_z), 'C06')
        cylinder(d, 0.064, 0.036, slot='armor', axis='X', n=16)
        for k in range(6):
            a = k * math.tau / 6
            d = detail(p, 'wheel captive hub nut', (-0.33 * w_scale, yy + 0.092 * math.cos(a), wheel_z + 0.092 * math.sin(a)), 'H05')
            fastener(d, (0, 0, 0), 'X', 0.011)
        d = detail(p, 'swing suspension arm', (0.08 * w_scale, yy + 0.04, -0.13), 'C07')
        box(d, (0.10, 0.22, 0.07), slot='steel', rotation=(0.45, 0, 0))
        d = detail(p, 'compact damper cylinder', (0.22 * w_scale, yy, 0.01), 'C08')
        cylinder(d, 0.038, 0.18, slot='armor', n=16)
        d = detail(p, 'damper chrome piston', (0.22 * w_scale, yy, -0.11), 'C08')
        cylinder(d, 0.020, 0.14, slot='steel', n=14)
        d = detail(p, 'suspension bump stop', (-0.11 * w_scale, yy, 0.01), 'C09')
        box(d, (0.07, 0.10, 0.07), slot='dark')

    if middle:
        end_specs = [(-0.75, 0.04, 'compensating idler'), (0.75, 0.04, 'drive sprocket')]
    elif rear:
        end_specs = [(0.68, 0.04, 'compensating idler'), (-0.64, 0.16, 'drive sprocket')]
    else:
        end_specs = [(-0.78, 0.04, 'compensating idler'), (0.64, 0.18, 'drive sprocket')]

    end_r = 0.195 if middle else 0.21
    drive_y, drive_z = end_specs[1][0], end_specs[1][1]
    for yy, zz, label in end_specs:
        d = detail(p, label, (0.0, yy, zz), 'C04')
        ring(d, end_r, 0.140, 0.54 * w_scale, slot='steel', axis='X', n=28)
        for x in (-0.22 * w_scale, 0.22 * w_scale):
            cylinder(d, 0.140, 0.055, (x, 0, 0), 'armor', 'X', 20)
        cylinder(d, 0.075, 0.60 * w_scale, slot='dark', axis='X', n=18)
        if label == 'drive sprocket':
            drive_y, drive_z = yy, zz
            for k in range(12):
                a = k * math.tau / 12
                d = detail(p, 'sprocket replaceable tooth', (0.0, yy + end_r * math.cos(a), zz + end_r * math.sin(a)), 'C04')
                box(d, (0.56 * w_scale, 0.045, 0.045), slot='steel', rotation=(a, 0, 0))
        else:
            sgn = -1 if yy < 0 else 1
            d = detail(p, 'idler tension adjusting arm', (0.10 * w_scale, yy + sgn * 0.04, zz - 0.10), 'C10')
            box(d, (0.10, 0.24, 0.08), slot='steel')
            d = detail(p, 'idler tension actuator', (0.10 * w_scale, yy - sgn * 0.02, zz - 0.02), 'C10')
            cylinder(d, 0.034, 0.18, slot='dark', axis='Y', n=14)

    roller_z = 0.19 if middle else 0.22
    for yy in (-0.24, 0.24):
        d = detail(p, 'upper return roller', (0.0, yy, roller_z), 'C05')
        cylinder(d, 0.076, 0.48 * w_scale, slot='dark', axis='X', n=18)
        cylinder(d, 0.044, 0.52 * w_scale, slot='steel', axis='X', n=14)

    bx = -0.32 * w_scale
    d = detail(p, 'brake rotor twin friction faces', (bx, drive_y, drive_z), 'C06')
    for dx in (-0.016, 0.016):
        ring(d, 0.172, 0.088, 0.010, (dx, 0, 0), 'steel', 'X', 36)
    for k in range(12):
        a = k * math.tau / 12
        box(d, (0.026, 0.072, 0.014), (0, 0.130 * math.cos(a), 0.130 * math.sin(a)), 'dark', 0.002, (a, 0, 0))
    d = detail(p, 'floating brake rotor hat', (bx, drive_y, drive_z), 'C06')
    cylinder(d, 0.086, 0.058, slot='dark', axis='X', n=20)
    ring(d, 0.096, 0.074, 0.068, slot='steel', axis='X', n=20)
    d = detail(p, 'brake caliper bridge', (bx - 0.01, drive_y, drive_z + 0.130), 'C06')
    shell(d, (0.11, 0.18, 0.068), slot='armor')
    d = detail(p, 'brake line and fitting', family='H02')
    hose(d, [(bx + 0.02, drive_y, drive_z + 0.165), (bx + 0.12, drive_y + 0.06, drive_z + 0.155), (0.14 * w_scale, 0.12, 0.17), (0.18 * w_scale, -0.14, 0.08)], 0.010, 'dark')

    # Add center guides & low-profile flush end connectors onto existing tread shoes in this group.
    for shoe in [e for e in list(ctx['details']) if e['group'] == p.name and e['label'].startswith('tread shoe ')]:
        orig = ctx['obj'](shoe['node'])
        d = detail(p, 'track center guide', tuple(orig.location), 'C02')
        d.rotation_euler = orig.rotation_euler
        side(d, [(-0.030, -0.086), (0.030, -0.086), (0.026, -0.026), (-0.026, -0.026)], 0.052, slot='steel', bevel=0.003)
        for ex in (-0.35 * (0.91 if middle else 1.0), 0.35 * (0.91 if middle else 1.0)):
            d = detail(p, 'rubber bushed track end connector', tuple(orig.location), 'C03')
            d.rotation_euler = orig.rotation_euler
            box(d, (0.068, 0.080, 0.042), (ex, 0.032, -0.008), 'armor', 0.004)


def build_middle_pod_armor_and_stowed_leg(ctx, p):
    """Build E01's rounded-hexagonal sponson armor shrouding the middle belt + heavy stowed outrigger leg.

    Exterior-reuse architecture:
    - Front & Rear C-bolster cheeks wrap around the ends of the middle track loop so belt pads do not stick out
      around the side armor in Tank Mode (tank-left-color.png), and retract beneath the lifted hull winglet
      to frame the wide Siege Mode outrigger bay (siege-left-color.png).
    - Center outrigger door hinges up/out as the upper thigh armor hood while the heavy ribbed knee block,
      curved hydraulic manifolds, and broad twin-claw artillery spade deploy out to |x| ~ 3.22.
    """
    detail = ctx['detail']
    box = ctx['box']
    shell = ctx['shell']
    cylinder = ctx['cylinder']
    ring = ctx['ring']
    side = ctx['side']
    plan = ctx['plan']
    fastener = ctx['fastener']
    hose = ctx['hose']

    # E01 center is at x = -1.78 -> outer armor face reaches x = -2.17 (world W = 4.34).
    # Deep wraparound C-bolsters shroud y in [-1.24, +1.24] and z in [-0.46, +0.48], completely framing the belt!
    front_outer = [(-0.88, -0.45), (-1.24, -0.06), (-1.24, 0.14), (-0.90, 0.48), (-0.33, 0.48), (-0.33, -0.45)]
    front_wrap = [(-0.91, -0.47), (-1.27, -0.07), (-1.27, 0.15), (-0.93, 0.50), (-0.72, 0.50), (-0.98, 0.10), (-0.98, -0.04), (-0.72, -0.47)]
    front_inner = [(-0.80, -0.34), (-1.09, -0.03), (-1.09, 0.11), (-0.82, 0.36), (-0.36, 0.36), (-0.36, -0.34)]
    d = detail(p, 'middle front C-bolster frame', (-0.27, 0.0, 0.02), 'B02')
    side(d, front_outer, 0.20, slot='steel', bevel=0.018)
    # Inboard wraparound lip shrouding the front belt arc so no saw-teeth poke out in side view
    side(d, front_wrap, 0.52, (0.16, 0.0, 0.0), slot='dark', bevel=0.014)
    d = detail(p, 'middle front C-bolster armor inset', (-0.364, 0.0, 0.02), 'B06')
    side(d, front_inner, 0.042, slot='armor', bevel=0.010)
    for yy in (-0.78, -0.48):
        for zz in (-0.20, 0.22):
            d = detail(p, 'middle front cheek bolt', (-0.388, yy, zz), 'H05')
            fastener(d, (0, 0, 0), 'X', 0.013)

    rear_outer = [(0.33, -0.45), (0.88, -0.45), (1.24, -0.06), (1.24, 0.14), (0.90, 0.48), (0.33, 0.48)]
    rear_wrap = [(0.72, -0.47), (0.98, -0.04), (0.98, 0.10), (0.72, 0.50), (0.93, 0.50), (1.27, 0.15), (1.27, -0.07), (0.91, -0.47)]
    rear_inner = [(0.36, -0.34), (0.80, -0.34), (1.09, -0.03), (1.09, 0.11), (0.82, 0.36), (0.36, 0.36)]
    d = detail(p, 'middle rear C-bolster frame', (-0.27, 0.0, 0.02), 'B02')
    side(d, rear_outer, 0.20, slot='steel', bevel=0.018)
    side(d, rear_wrap, 0.52, (0.16, 0.0, 0.0), slot='dark', bevel=0.014)
    d = detail(p, 'middle rear C-bolster armor inset', (-0.364, 0.0, 0.02), 'B06')
    side(d, rear_inner, 0.042, slot='armor', bevel=0.010)
    for yy in (0.48, 0.78):
        for zz in (-0.20, 0.22):
            d = detail(p, 'middle rear cheek bolt', (-0.388, yy, zz), 'H05')
            fastener(d, (0, 0, 0), 'X', 0.013)

    # Continuous top canopy & lower beveled rub rail shrouding top/bottom belt runs in side view
    d = detail(p, 'middle pod upper tread fender', (-0.03, 0.0, 0.46), 'B01')
    shell(d, (0.70, 1.92, 0.11), slot='steel', inset=0.88, bevel=0.014)
    box(d, (0.58, 1.76, 0.05), (0.04, 0.0, -0.04), 'dark', 0.006)
    d = detail(p, 'middle pod lower rub rail', (-0.29, 0.0, -0.39), 'B02')
    shell(d, (0.18, 1.78, 0.11), slot='steel', inset=0.88, bevel=0.012)

    # 3) Center Outrigger Stabilizer Door (y in [-0.33, +0.33]) - flush co-planar with front & rear C-bolsters
    d = detail(p, 'outrigger center door frame', (-0.28, 0.0, 0.02), 'G02')
    box(d, (0.18, 0.65, 0.90), slot='steel', bevel=0.014)
    d = detail(p, 'outrigger center recessed seam', (-0.360, 0.0, 0.02), 'B06')
    box(d, (0.036, 0.62, 0.76), slot='dark', bevel=0.005)
    for s_y in (-1, 1):
        d = detail(p, 'outrigger split armor panel', (-0.372, s_y * 0.168, 0.01), 'G02')
        box(d, (0.030, 0.255, 0.70), slot='armor', bevel=0.008)
        for zz in (-0.23, 0.23):
            fastener(d, (-0.017, s_y * 0.06, zz), 'X', 0.012)
    d = detail(p, 'outrigger center vent block', (-0.374, 0.0, 0.20), 'G03')
    box(d, (0.032, 0.17, 0.30), slot='steel', bevel=0.006)
    for k in range(3):
        box(d, (0.036, 0.115, 0.022), (-0.003, 0.0, 0.03 + k * 0.050), 'dark', 0.002)

    # 4) Heavy Stowed Outrigger Knee Block, Twin Hydraulic Manifolds & Broad Twin-Claw Artillery Spade
    # Tucked cleanly inside E01's inboard pocket in Tank Mode (|x| <= 2.17), deploying out to |x| ~ 3.22 in Siege Mode.
    d = detail(p, 'stowed outrigger shoulder trunnion', (0.28, 0.0, 0.22), 'G01')
    cylinder(d, 0.145, 0.58, slot='dark', axis='Y', n=24)
    ring(d, 0.165, 0.11, 0.62, slot='steel', axis='Y', n=24)

    # Chunky ribbed central knee/drum block + curved dark side pipes (siege-left-color.png & siege-front-quarter-color.png)
    d = detail(p, 'stowed outrigger knee knuckle', (0.24, 0.0, 0.0), 'G04')
    shell(d, (0.36, 0.58, 0.34), slot='steel', inset=0.85, bevel=0.014)
    shell(d, (0.40, 0.42, 0.28), (-0.03, 0.0, -0.02), 'armor', inset=0.86, bevel=0.012)
    for ry in (-0.15, -0.05, 0.05, 0.15):
        box(d, (0.06, 0.042, 0.25), (-0.19, ry, -0.01), 'dark', 0.004)
    for s_y in (-1, 1):
        hose(d, [(-0.04, s_y * 0.26, 0.08), (-0.16, s_y * 0.36, 0.02), (-0.18, s_y * 0.38, -0.14), (-0.10, s_y * 0.28, -0.24)], 0.046, 'dark')

    d = detail(p, 'stowed outrigger hydraulic cylinder', (0.34, 0.0, 0.06), 'G06')
    for ay in (-0.16, 0.16):
        cylinder(d, 0.058, 0.26, (0.0, ay, 0.0), 'armor', 'Z', 16)
        cylinder(d, 0.036, 0.22, (0.0, ay, -0.15), 'steel', 'Z', 14)
    d = detail(p, 'stowed outrigger guide link', (0.20, 0.0, -0.02), 'G05')
    for ay in (-0.25, 0.25):
        box(d, (0.065, 0.048, 0.28), (0.0, ay, 0.0), 'warning', 0.005)
    d = detail(p, 'stowed outrigger service hoses', family='H01')
    for s_y in (-1, 1):
        hose(d, [(0.38, s_y * 0.38, 0.24), (0.33, s_y * 0.36, 0.06), (0.28, s_y * 0.26, -0.08), (0.24, s_y * 0.18, -0.15)], 0.032, 'dark')

    # Broad load-bearing ankle saddle & stepped ground spade center
    d = detail(p, 'stowed outrigger ankle collar', (0.42, 0.0, -0.18), 'G08')
    shell(d, (0.34, 0.56, 0.14), slot='steel', inset=0.85, bevel=0.010)
    box(d, (0.28, 0.46, 0.08), (-0.02, 0.0, 0.06), 'armor', 0.008)

    d = detail(p, 'stowed ground shoe center', (0.46, 0.0, -0.23), 'G09')
    # Wide stepped trapezoid spade base matching siege-left, siege-front & siege-top
    pad = [(-0.34, -0.28), (-0.20, -0.42), (0.22, -0.36), (0.30, -0.20), (0.30, 0.20), (0.22, 0.36), (-0.20, 0.42), (-0.34, 0.28)]
    plan(d, pad, 0.16, slot='steel', inset=0.82, bevel=0.012)
    plan(d, [(x * 0.84, y * 0.84) for x, y in pad], 0.065, (-0.01, 0.0, 0.095), 'armor', inset=0.84, bevel=0.008)
    shell(d, (0.36, 0.52, 0.12), (-0.03, 0.0, 0.16), 'steel', inset=0.84, bevel=0.010)
    ring(d, 0.23, 0.14, 0.07, (-0.04, 0.0, 0.135), 'dark', 'Z', 24)
    cylinder(d, 0.18, 0.15, (-0.04, 0.0, 0.21), 'steel', 'Z', 24)
    cylinder(d, 0.105, 0.62, (-0.04, 0.0, 0.22), 'dark', 'Y', 20)
    for sy in (-1, 1):
        ring(d, 0.12, 0.068, 0.042, (-0.04, sy * 0.315, 0.22), 'armor', 'Y', 20)
        fastener(d, (-0.04, sy * 0.34, 0.22), 'Y', 0.024)
    for yy in (-0.26, 0.0, 0.26):
        box(d, (0.42, 0.075, 0.042), (-0.02, yy, -0.082), 'dark', 0.005)

    for s_y in (-1, 1):
        d = detail(p, 'stowed ground claw fork toe', (0.42, s_y * 0.27, -0.23), 'G10')
        # Pronounced twin splayed artillery claws with open U-notch between toes (siege-top-color.png)
        toe = [(-0.34, 0.04), (0.14, 0.02), (0.12, 0.24), (-0.16, 0.42), (-0.68, 0.38), (-0.75, 0.20), (-0.48, 0.08)]
        toe = [(x, s_y * y) for x, y in (toe if s_y > 0 else reversed(toe))]
        plan(d, toe, 0.175, slot='steel', inset=0.76, bevel=0.010)
        plan(d, [(-0.22 + (x + 0.22) * 0.74, y * 0.78) for x, y in toe], 0.048, (-0.02, 0.0, 0.095), 'armor', inset=0.84, bevel=0.006)
        for yy in (0.16, 0.30):
            box(d, (0.44, 0.052, 0.034), (-0.26, s_y * yy, -0.090), 'dark', 0.004)
        cylinder(d, 0.080, 0.38, (-0.08, 0.0, 0.0), slot='dark', axis='X', n=16)
        ring(d, 0.088, 0.048, 0.042, (-0.25, 0.0, 0.0), 'steel', 'X', 16)
        # Fold upward inside the transport bay so nothing protrudes in Tank Mode.
        d.rotation_euler.x = s_y * math.radians(74)


def build_crew_interior_and_hatch(ctx):
    """Populate 3-crew forward cabin inside A01, turret basket in D01, and hinged dorsal hatch in F02."""
    detail = ctx['detail']
    box = ctx['box']
    shell = ctx['shell']
    cylinder = ctx['cylinder']
    ring = ctx['ring']
    fastener = ctx['fastener']
    hose = ctx['hose']
    obj = ctx['obj']
    covers = []

    p = obj('A01')
    d = detail(p, 'crew compartment raised floor', (0.0, -0.14, 0.06), 'I01')
    box(d, (1.42, 2.10, 0.06), slot='steel')
    for x in (-0.48, 0.0, 0.48):
        d = detail(p, 'floor non slip panel', (x, -0.14, 0.10), 'I01')
        box(d, (0.42, 1.96, 0.016), slot='dark')
    for x, yy, zz, name in [(0.0, -0.96, 0.16, 'driver'), (-0.36, 0.08, 0.36, 'commander'), (0.36, 0.08, 0.36, 'gunner')]:
        d = detail(p, name + ' seat pedestal', (x, yy, zz), 'I01')
        cylinder(d, 0.085, 0.22, slot='steel', n=16)
        box(d, (0.32, 0.34, 0.035), (0, 0, -0.10), 'dark')
        d = detail(p, name + ' seat cushion', (x, yy, zz + 0.15), 'I01')
        shell(d, (0.32, 0.38, 0.10), slot='upholstery', inset=0.90)
        d = detail(p, name + ' seat back', (x, yy + 0.15, zz + 0.38), 'I01')
        box(d, (0.32, 0.10, 0.42), slot='upholstery', bevel=0.028)
        d = detail(p, name + ' seat head bolster', (x, yy + 0.15, zz + 0.64), 'I01')
        shell(d, (0.28, 0.13, 0.13), slot='upholstery', inset=0.90)
        for dx in (-0.11, 0.11):
            d = detail(p, name + ' safety harness', (x + dx, yy + 0.10, zz + 0.38), 'H02')
            box(d, (0.028, 0.016, 0.32), slot='warning', bevel=0.002)

    d = detail(p, 'driver dashboard', (0.0, -1.28, 0.44), 'I01')
    box(d, (0.62, 0.16, 0.26), slot='armor', rotation=(0.20, 0, 0))
    for x in (-0.18, 0.0, 0.18):
        d = detail(p, 'dashboard inset display', (x, -1.37, 0.48), 'H06')
        box(d, (0.13, 0.022, 0.10), slot='dark')
        box(d, (0.10, 0.010, 0.065), (0, -0.014, 0), 'light', 0.002)
    for x in (-0.10, 0.10):
        d = detail(p, 'driver control grip', (x, -1.08, 0.34), 'I01')
        cylinder(d, 0.018, 0.20, slot='steel', n=12)

    for x in (-0.64, 0.64):
        d = detail(p, 'side console cabinet', (x, 0.06, 0.36), 'I01')
        box(d, (0.18, 0.78, 0.28), slot='armor')
        for j in range(3):
            d = detail(p, 'console access cover', (x, -0.18 + j * 0.22, 0.51), 'I02')
            box(d, (0.15, 0.18, 0.022), slot='dark')
            fastener(d, (0, 0, 0.016), radius=0.010)
        for z in (0.30, 0.52, 0.72):
            d = detail(p, 'portrait inspired cyan status lamp', (x * 1.08, -0.34, z), 'H06')
            box(d, (0.032, 0.065, 0.042), slot='indicator', bevel=0.008)

    d = detail(p, 'aft crew compartment bulkhead', (0.0, 0.86, 0.38), 'I01')
    box(d, (1.46, 0.07, 0.64), slot='dark')
    for x in (-0.58, -0.42, 0.42, 0.58):
        d = detail(p, 'portrait inspired vertical service pipe', (x, 0.80, 0.44), 'H02')
        cylinder(d, 0.028, 0.56, slot='steel', n=12)
    for x in (-0.70, 0.70):
        d = detail(p, 'interior cable trunk', family='H02')
        hose(d, [(x, -1.12, 0.12), (x, -0.58, 0.26), (x, 0.34, 0.28), (x, 0.78, 0.56)], 0.022, 'dark')

    p_d01 = obj('D01')
    d = detail(p_d01, 'opaque turret basket enclosure', (0.0, 0.0, -0.04), 'I01')
    ring(d, 0.68, 0.62, 0.34, slot='dark', axis='Z', n=36)
    covers.append(d.name)
    d = detail(p_d01, 'turret basket safety rim', (0.0, 0.0, -0.14), 'I01')
    ring(d, 0.62, 0.57, 0.045, slot='steel', axis='Z', n=36)

    return covers
