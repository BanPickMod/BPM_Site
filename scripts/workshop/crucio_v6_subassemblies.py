"""Detailed sub-assemblies for Crucio v6 Tank Mode Master:
1. Compact running gear & coaxial disc brakes inside all 6 track modules (B01-B04, E01-E02).
2. Flush 3-section outer armor + internally stowed articulated outrigger leg & dual-claw foot inside E01/E02
   (zero external side scaffolding; every exterior piece directly becomes a Siege Mode bay bolster or leg).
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
    carrier_len = 1.48 if middle else (1.28 if rear else 1.38)
    for x in (-0.30 * w_scale, 0.30 * w_scale):
        box(d, (0.055, carrier_len, 0.12), (x, 0.0, -0.05), 'dark')
    for yy in (-0.46, 0.0, 0.46):
        box(d, (0.62 * w_scale, 0.06, 0.10), (0.0, yy, -0.05), 'steel')

    # Inboard swing-chassis trunnion housing (reused as the corner splay pivot in Siege Mode).
    if not middle:
        piv_y = 0.34 if not rear else -0.34
        d = detail(p, 'inboard swing trunnion mount', (0.34, piv_y, 0.08), 'D01')
        shell(d, (0.28, 0.48, 0.34), slot='steel', inset=0.88)
        cylinder(d, 0.13, 0.32, (0.04, 0.0, 0.0), 'dark', 'X', 24)
        ring(d, 0.15, 0.10, 0.08, (0.16, 0.0, 0.0), 'armor', 'X', 24)

    wheel_ys = (-0.44, 0.0, 0.44) if middle else (-0.34, 0.0, 0.34)
    wheel_z = -0.26
    for yy in wheel_ys:
        for x in (-0.23 * w_scale, 0.23 * w_scale):
            d = detail(p, 'paired road wheel rubber tire', (x, yy, wheel_z), 'C05')
            ring(d, 0.185, 0.138, 0.13, slot='dark', axis='X', n=28)
            d = detail(p, 'paired road wheel rim', (x, yy, wheel_z), 'C05')
            cylinder(d, 0.138, 0.115, slot='armor', axis='X', n=24)
            ring(d, 0.135, 0.088, 0.125, slot='steel', axis='X', n=24)
        d = detail(p, 'road wheel axle', (0.0, yy, wheel_z), 'C06')
        cylinder(d, 0.052, 0.58 * w_scale, slot='steel', axis='X', n=18)
        d = detail(p, 'wheel hub dust cover', (-0.31 * w_scale, yy, wheel_z), 'C06')
        cylinder(d, 0.064, 0.036, slot='armor', axis='X', n=16)
        for k in range(6):
            a = k * math.tau / 6
            d = detail(p, 'wheel captive hub nut', (-0.33 * w_scale, yy + 0.095 * math.cos(a), wheel_z + 0.095 * math.sin(a)), 'H05')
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
        end_specs = [(-0.84, 0.08, 'compensating idler'), (0.84, 0.08, 'drive sprocket')]
    elif rear:
        end_specs = [(0.68, 0.06, 'compensating idler'), (-0.64, 0.16, 'drive sprocket')]
    else:
        end_specs = [(-0.78, 0.06, 'compensating idler'), (0.64, 0.18, 'drive sprocket')]

    drive_y, drive_z = end_specs[1][0], end_specs[1][1]
    for yy, zz, label in end_specs:
        d = detail(p, label, (0.0, yy, zz), 'C04')
        ring(d, 0.21, 0.145, 0.54 * w_scale, slot='steel', axis='X', n=28)
        for x in (-0.22 * w_scale, 0.22 * w_scale):
            cylinder(d, 0.145, 0.055, (x, 0, 0), 'armor', 'X', 20)
        cylinder(d, 0.075, 0.60 * w_scale, slot='dark', axis='X', n=18)
        if label == 'drive sprocket':
            drive_y, drive_z = yy, zz
            for k in range(12):
                a = k * math.tau / 12
                d = detail(p, 'sprocket replaceable tooth', (0.0, yy + 0.21 * math.cos(a), zz + 0.21 * math.sin(a)), 'C04')
                box(d, (0.56 * w_scale, 0.05, 0.05), slot='steel', rotation=(a, 0, 0))
        else:
            sgn = -1 if yy < 0 else 1
            d = detail(p, 'idler tension adjusting arm', (0.10 * w_scale, yy + sgn * 0.04, zz - 0.10), 'C10')
            box(d, (0.10, 0.26, 0.08), slot='steel')
            d = detail(p, 'idler tension actuator', (0.10 * w_scale, yy - sgn * 0.02, zz - 0.02), 'C10')
            cylinder(d, 0.034, 0.20, slot='dark', axis='Y', n=14)

    for yy in (-0.24, 0.24):
        d = detail(p, 'upper return roller', (0.0, yy, 0.22), 'C05')
        cylinder(d, 0.082, 0.48 * w_scale, slot='dark', axis='X', n=18)
        cylinder(d, 0.046, 0.52 * w_scale, slot='steel', axis='X', n=14)

    bx = -0.32 * w_scale
    d = detail(p, 'brake rotor twin friction faces', (bx, drive_y, drive_z), 'C06')
    for dx in (-0.016, 0.016):
        ring(d, 0.18, 0.09, 0.010, (dx, 0, 0), 'steel', 'X', 36)
    for k in range(12):
        a = k * math.tau / 12
        box(d, (0.026, 0.075, 0.014), (0, 0.135 * math.cos(a), 0.135 * math.sin(a)), 'dark', 0.002, (a, 0, 0))
    d = detail(p, 'floating brake rotor hat', (bx, drive_y, drive_z), 'C06')
    cylinder(d, 0.088, 0.058, slot='dark', axis='X', n=20)
    ring(d, 0.098, 0.076, 0.068, slot='steel', axis='X', n=20)
    d = detail(p, 'brake caliper bridge', (bx - 0.01, drive_y, drive_z + 0.135), 'C06')
    shell(d, (0.11, 0.19, 0.07), slot='armor')
    d = detail(p, 'brake line and fitting', family='H02')
    hose(d, [(bx + 0.02, drive_y, drive_z + 0.17), (bx + 0.12, drive_y + 0.06, drive_z + 0.16), (0.14 * w_scale, 0.12, 0.18), (0.18 * w_scale, -0.14, 0.08)], 0.010, 'dark')

    # Add center guides & end connectors onto existing tread shoes in this group.
    for shoe in [e for e in list(ctx['details']) if e['group'] == p.name and e['label'].startswith('tread shoe ')]:
        orig = ctx['obj'](shoe['node'])
        d = detail(p, 'track center guide', tuple(orig.location), 'C02')
        d.rotation_euler = orig.rotation_euler
        side(d, [(-0.032, -0.095), (0.032, -0.095), (0.028, -0.030), (-0.028, -0.030)], 0.055, slot='steel', bevel=0.003)
        for ex in (-0.36 * (0.92 if middle else 1.0), 0.36 * (0.92 if middle else 1.0)):
            d = detail(p, 'rubber bushed track end connector', tuple(orig.location), 'C03')
            d.rotation_euler = orig.rotation_euler
            box(d, (0.075, 0.085, 0.056), (ex, 0.035, -0.003), 'armor', 0.004)


def build_middle_pod_armor_and_stowed_leg(ctx, p):
    """Build E01's sleek flush 3-part outer stadium armor matching tank-left-color.png.

    Crucial exterior-reuse architecture:
    - Front C-bolster cheek & Rear C-bolster cheek form the left/right ends of the flush outer skirt in Tank Mode,
      and slide inward with E01 to become the exact C-shaped Siege Mode outrigger bay bolsters (siege-left-color.png).
    - Center panel is the outer face of the upper outrigger arm; tucked directly behind it inside the inner pod bay
      is the folded knee drum, ankle, and dual-claw stabilizer foot (zero protruding side cages in Tank Mode!).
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

    # Outer face sits at local x = -0.34 (since E01 center is at x = -1.78 -> outer face at x = -2.168).
    # 1) Front C-bolster cheek (y in [-1.14, -0.34]) - matches left curved end of middle pod in tank-left-color.png
    front_outer = [(-0.84, -0.40), (-1.14, -0.06), (-1.14, 0.14), (-0.84, 0.46), (-0.34, 0.46), (-0.34, -0.40)]
    front_inner = [(-0.77, -0.30), (-1.01, -0.03), (-1.01, 0.10), (-0.77, 0.35), (-0.36, 0.35), (-0.36, -0.30)]
    d = detail(p, 'middle front C-bolster frame', (-0.31, 0.0, 0.02), 'B02')
    side(d, front_outer, 0.12, slot='steel', bevel=0.014)
    d = detail(p, 'middle front C-bolster armor inset', (-0.355, 0.0, 0.02), 'B06')
    side(d, front_inner, 0.036, slot='armor', bevel=0.009)
    for yy in (-0.74, -0.46):
        for zz in (-0.18, 0.22):
            d = detail(p, 'middle front cheek bolt', (-0.378, yy, zz), 'H05')
            fastener(d, (0, 0, 0), 'X', 0.013)

    # 2) Rear C-bolster cheek (y in [+0.34, +1.14]) - matches right curved end of middle pod in tank-left-color.png
    rear_outer = [(0.34, -0.40), (0.84, -0.40), (1.14, -0.06), (1.14, 0.14), (0.84, 0.46), (0.34, 0.46)]
    rear_inner = [(0.36, -0.30), (0.77, -0.30), (1.01, -0.03), (1.01, 0.10), (0.77, 0.35), (0.36, 0.35)]
    d = detail(p, 'middle rear C-bolster frame', (-0.31, 0.0, 0.02), 'B02')
    side(d, rear_outer, 0.12, slot='steel', bevel=0.014)
    d = detail(p, 'middle rear C-bolster armor inset', (-0.355, 0.0, 0.02), 'B06')
    side(d, rear_inner, 0.036, slot='armor', bevel=0.009)
    for yy in (0.46, 0.74):
        for zz in (-0.18, 0.22):
            d = detail(p, 'middle rear cheek bolt', (-0.378, yy, zz), 'H05')
            fastener(d, (0, 0, 0), 'X', 0.013)

    # Continuous top/bottom stadium rim strips tying the pod profile cleanly together in Tank Mode
    d = detail(p, 'middle pod upper tread fender', (0.0, 0.0, 0.49), 'B01')
    shell(d, (0.66, 1.72, 0.075), slot='dark', inset=0.94)
    d = detail(p, 'middle pod lower rub rail', (-0.33, 0.0, -0.34), 'B02')
    box(d, (0.09, 1.56, 0.075), slot='steel', bevel=0.010)

    # 3) Center Outrigger Stabilizer Door (y in [-0.32, +0.32]) - flush co-planar with front & rear C-bolsters!
    # Matches tank-left-color.png: top steel border, 3 horizontal center vent slots, and lower T-seam split plates.
    d = detail(p, 'outrigger center door frame', (-0.31, 0.0, 0.04), 'G02')
    box(d, (0.11, 0.64, 0.84), slot='steel', bevel=0.012)
    d = detail(p, 'outrigger center recessed seam', (-0.352, 0.0, 0.02), 'B06')
    box(d, (0.032, 0.61, 0.70), slot='dark', bevel=0.005)
    for s_y in (-1, 1):
        d = detail(p, 'outrigger split armor panel', (-0.365, s_y * 0.165, 0.02), 'G02')
        box(d, (0.028, 0.25, 0.66), slot='armor', bevel=0.007)
        for zz in (-0.22, 0.22):
            fastener(d, (-0.016, s_y * 0.06, zz), 'X', 0.012)
    # Central T-head block with 3 horizontal vent ribs (directly from tank-left-color.png)
    d = detail(p, 'outrigger center vent block', (-0.366, 0.0, 0.19), 'G03')
    box(d, (0.030, 0.16, 0.28), slot='steel', bevel=0.006)
    for k in range(3):
        box(d, (0.034, 0.11, 0.022), (-0.003, 0.0, 0.03 + k * 0.048), 'dark', 0.002)

    # 4) Compactly Stowed Outrigger Leg, Hydraulic Cylinder, Hoses & Dual-Claw Stabilizer Foot
    # Nested inside the inboard pocket of E01 (x in [+0.16, +0.46], i.e., world x in [-1.62, -1.32]),
    # completely concealed from the sleek outer silhouette in Tank Mode, ready to unfold in Siege Mode!
    d = detail(p, 'stowed outrigger shoulder trunnion', (0.28, 0.0, 0.20), 'G01')
    cylinder(d, 0.13, 0.52, slot='dark', axis='Y', n=24)
    ring(d, 0.145, 0.10, 0.56, slot='steel', axis='Y', n=24)
    d = detail(p, 'stowed outrigger knee knuckle', (0.28, 0.0, -0.02), 'G04')
    shell(d, (0.24, 0.46, 0.24), slot='steel', inset=0.86)
    for ry in (-0.13, 0.0, 0.13):
        box(d, (0.045, 0.05, 0.20), (-0.11, ry, 0.0), 'armor', 0.005)
    d = detail(p, 'stowed outrigger hydraulic cylinder', (0.36, 0.0, 0.06), 'G06')
    for ay in (-0.12, 0.12):
        cylinder(d, 0.046, 0.22, (0.0, ay, 0.0), 'armor', 'Z', 16)
        cylinder(d, 0.026, 0.18, (0.0, ay, -0.14), 'steel', 'Z', 14)
    d = detail(p, 'stowed outrigger guide link', (0.22, 0.0, -0.02), 'G05')
    for ay in (-0.21, 0.21):
        box(d, (0.045, 0.036, 0.24), (0.0, ay, 0.0), 'warning', 0.004)
    d = detail(p, 'stowed outrigger service hoses', family='H01')
    for s_y in (-1, 1):
        hose(d, [(0.38, s_y * 0.36, 0.22), (0.34, s_y * 0.34, 0.06), (0.30, s_y * 0.24, -0.06), (0.26, s_y * 0.16, -0.12)], 0.028, 'dark')
    # Folded ankle & dual-claw stabilizer pad stowed upright inside the inner bay pocket
    d = detail(p, 'stowed outrigger ankle collar', (0.29, 0.0, -0.18), 'G08')
    shell(d, (0.22, 0.44, 0.10), slot='steel', inset=0.86)
    d = detail(p, 'stowed ground shoe center', (0.34, 0.0, -0.24), 'G09')
    # Broad clipped heel and raised ankle saddle, like the game spade assembly.
    pad=[(-.30,-.24),(-.20,-.34),(.15,-.30),(.22,-.18),(.22,.18),(.15,.30),(-.20,.34),(-.30,.24)]
    plan(d,pad,.14,slot='steel',inset=.83)
    plan(d,[(x*.84,y*.84) for x,y in pad],.045,(0,0,.078),'armor',inset=.86)
    ring(d,.21,.13,.06,(-.04,0,.105),'dark','Z',24)
    cylinder(d,.17,.14,(-.04,0,.18),'steel','Z',24)
    cylinder(d,.09,.52,(-.04,0,.20),'dark','Y',20)
    for sy in (-1,1):
        ring(d,.105,.059,.035,(-.04,sy*.265,.20),'armor','Y',20)
        fastener(d,(-.04,sy*.287,.20),'Y',.022)
    for yy in (-.22,0,.22):
        box(d,(.34,.055,.035),(-.025,yy,-.070),'dark',.004)
    for s_y in (-1, 1):
        d = detail(p, 'stowed ground claw fork toe', (0.34, s_y * 0.24, -0.24), 'G10')
        # Angular toe, with a broad root and a clipped pointed outer spade.
        toe=[(-.14,-.025),(.14,-.025),(.14,.22),(.04,.40),(-.20,.36),(-.25,.22)]
        toe=[(x,s_y*y) for x,y in (toe if s_y>0 else reversed(toe))]
        plan(d,toe,.16,slot='steel',inset=.76,bevel=.008)
        plan(d,[(x*.72,y*.78) for x,y in toe],.035,(0,0,.082),'armor',inset=.84,bevel=.004)
        for yy in (.12,.25):
            box(d,(.24,.045,.030),(-.035,s_y*yy,-.083),'dark',.003)
        cylinder(d, .070, .30, slot='dark', axis='X', n=16)
        ring(d, .076, .041, .035, (-.15,0,0), 'steel', 'X', 16)
        # Fold upward at the root hinge inside the transport bay.
        d.rotation_euler.x = s_y * math.radians(70)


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
