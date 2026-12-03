"""Two-wing split-face presentation concept; input motion is never re-synthesized."""
import json
import re
import math
import numpy as np
from .config import CONFIG_DIR, OUTPUT_DIR
from .build_viewer import write_viewer


def build():
    source = (OUTPUT_DIR / 'direct_3d.html').read_text()
    match = re.search(r'const DATA=(.*),META=(.*),DIMS=(.*),AUDIT=(.*);\n', source)
    frames, meta, _, audit = map(json.loads, match.groups())
    cfg = json.loads((CONFIG_DIR / 'presentation/mockup.json').read_text())
    printed = json.loads((CONFIG_DIR/'presentation/printed_mockup.json').read_text())
    cfg['printed_wall'] = printed['wall']
    cfg['shoulder_outline'] = printed['shoulder_outline']
    wall_thickness = printed['wall']['thickness']
    wall_gap = cfg['wall_inner_gap_mm']
    if wall_gap <= 0:
        raise ValueError('wall_inner_gap_mm must be positive')
    wall_center = (wall_gap + wall_thickness) / 2
    cfg.update(two_wings=True, split_face=True, support_planes_x_mm=[-wall_center, wall_center])
    cfg['l_link_reference'] = json.loads((CONFIG_DIR / 'presentation/l_link_reference.json').read_text())
    cfg['gear_stack'] = {'wing_teeth':25, 'motor_teeth':25,
                         'module_mm':2.54, 'gear_width_mm':cfg['gear_face_width_mm'], 'motor_size_mm':[24,20,20]}
    # Register both complete wings to the four existing support holes.
    planes = {'crank1':-20, 'coupler1':-40, 'rocker1':-34, 'inner_spar':-34,
              'crank2_direct':20, 'rod2_direct':40, 'elbow_horn':34, 'outer_spar':34}
    shift_depth = (wall_gap - 20) / 2
    def outside(x):
        return x + math.copysign(1, x) * shift_depth

    planes = {part: outside(x) for part, x in planes.items()}
    for frame in frames:
        # The prior viewer carries a separate through-wall motor shaft.
        frame['parts'] = [part for part in frame['parts'] if part['name'] != 'top_motor_shaft']
        for part in frame['parts']:
            side, _, name = part['name'].partition('/')
            if side not in ('R', 'L'):
                continue
            if name == 'outer_spar':
                # The supplied L has a 150 mm wingtip arm; the frozen design uses 187.5 mm.
                for axis in (1, 2):
                    part['q'][axis] = part['p'][axis] + (part['q'][axis] - part['p'][axis]) * (150 / 187.5)
            shift = 16 if side == 'R' else -16
            for end in ('p', 'q'):
                part[end][1] += shift
                if name in planes:
                    part[end][0] = planes[name]
                elif name in ('motor_shaft', 'shoulder_shaft'):
                    part[end][0] = outside(part[end][0])
        frame.update(gears=[], panels={}, panel_variants={'tapered':{}, 'rectangular':{}},
                     rib_variants={'tapered':{}, 'rectangular':{}}, rigid_faces=[])
        p = {part['name']:part for part in frame['parts']}
        right = p['R/crank1']['p']; left = p['L/crank1']['p']; z = right[2]
        # Center the equal-size motor gear over the right input shaft.
        motor = [0, right[1], z+66]
        def mesh(phase, za, zb, a, b):
            beta=math.atan2(b[2]-a[2],b[1]-a[1])
            return beta+math.pi-math.pi/zb-(za/zb)*(phase-beta)
        angle=math.radians(frame['theta_deg'])
        op=[0,right[1],right[2]]; ol=[0,left[1],left[2]]
        pl=mesh(angle,25,25,op,ol); pm=mesh(angle,25,25,op,motor)
        frame['gears']=[{'name':name,'center':center,'phase':phase,'mirror':1,'profile':profile,'face_width_mm':cfg['gear_face_width_mm']}
                        for name,center,phase,profile in [('R/wing_gear',op,angle,'printed25'),
                        ('L/wing_gear',ol,pl,'printed25'),('motor_pinion',motor,pm,'printed25')]]
    meta.update(name='Two-wing split-face mockup', mockup=True, split_mockup=True,
                mockup_bridge=False, mockup_settings=cfg, description='', files_folder='working_mockup/',
                scene_radius=250, view_center_y=0, boxes=[], plates=[], covers=[], scale_reference=False)
    meta['gear_profiles']['printed25'] = printed['wing_gear_outline']
    motor_center=frames[0]['gears'][-1]['center']
    # Rear-wall saddle extends under the motor, pinion is between the walls.
    meta['boxes']=[{'name':'motor_placeholder','center':[wall_center+8,motor_center[1],motor_center[2]],'size':[24,20,20]}]
    # Conservative sampled screen: 6 mm pivot shafts against unrelated 18 mm blue bars.
    collisions={}
    for frame in frames:
        parts={p['name']:p for p in frame['parts']}
        for shaft_side in ('R','L'):
            def pt(name,end): return parts[shaft_side+'/'+name][end]
            joints={'O':(pt('crank1','p'),(-23.85,23.85)), 'A':(pt('crank1','q'),(-47.85,-12.15)),
                    'B':(pt('rocker1','q'),(-47.85,-26.15)), 'S':(pt('rocker1','p'),(-41.85,19.35)),
                    'D':(pt('crank2_direct','q'),(12.15,47.85)), 'E':(pt('inner_spar','q'),(-46.85,41.85)),
                    'Q':(pt('elbow_horn','q'),(26.15,47.85))}
            for bar_side in ('R','L'):
                for bar,links in [('crank1',{'O','A'}),('coupler1',{'A','B'}),('crank2_direct',{'O','D'}),('rod2_direct',{'D','Q'})]:
                    part=parts[bar_side+'/'+bar];a=np.array(part['p']);b=np.array(part['q']);axis=b[1:]-a[1:];den=float(axis@axis)
                    for joint,(p,(lo,hi)) in joints.items():
                        lo, hi = outside(lo), outside(hi)
                        if shaft_side==bar_side and joint in links:continue
                        if hi<a[0]-1.85 or lo>a[0]+1.85:continue
                        u=max(0,min(1,float((np.array(p[1:])-a[1:])@axis/den)))
                        dist=float(np.linalg.norm(np.array(p[1:])-(a[1:]+u*axis)))
                        if dist<12:
                            key=f'{shaft_side}/{joint} shaft vs {bar_side}/{bar}';gap=dist-12
                            if key not in collisions or gap<collisions[key]['gap_mm']:
                                collisions[key]={'parts':key,'gap_mm':round(gap,3),'theta_deg':frame['theta_deg']}
    report={'scope':'Sampled 6 mm shaft vs 18 mm blue-bar centerline envelopes only; no triangle, L, collars, supports, gears, motor or continuous-motion collision audit.',
            'samples':len(frames),'status':'FAIL' if collisions else 'NO CONFLICTS IN LIMITED SCREEN',
            'conflicts':list(collisions.values()),'build_ready':False}
    dims = {'Wall':'142.7 × 77.7 × 3 mm · four Ø9.99 mm holes', 'Input spacing':'66 mm', 'Inside wall gap':f'{wall_gap:g} mm', 'Input shafts':'6 mm D-shafts with direct-fit cranks',
            'Inner link':'Cropped S–B–E shoulder L, 3.7 mm thick', 'Wing gears':'25 teeth · approx. 68.4 mm OD',
            'Gear to ground':'3.5 mm nominal with walls on level ground',
            'Gear / shaft':'Gear tips overlap the modeled continuous Ø6 mm shoulder shaft by up to 2.2 mm', 'Upper hole to edge':'1.46 mm',
            'Motor':'Zip-tied above rear wall · matching 25-tooth gear · mount height illustrative',
            'Wing clearance':'Allow 150 mm of open space below the wall base for the downstroke.',
            'Face':'Three glue-on posts · two upper and one lower · 36 mm projection'}
    write_viewer(frames, meta, dims, audit, OUTPUT_DIR / 'working_mockup_3d.html')
    out = OUTPUT_DIR / 'working_mockup'
    out.mkdir(exist_ok=True)
    (out / 'shaft_bar_screen.json').write_text(json.dumps(report,indent=2)+'\n')
    from .spacer_schedule import write_schedule
    write_schedule(cfg, planes, out / 'spacers.md')
    (out / 'build_notes.md').write_text("""# Printed-wall two-wing mockup

The 142.7 × 77.7 × 3 mm walls are spaced 55 mm apart inside and use the four original 9.99 mm bores.
Inputs are 66 mm apart and 37.7 mm above the base. Each shoulder is
10 mm outward and 33.541 mm higher, leaving 1.464 mm above its hole.
Both inner links follow replacement_triangle_L_opposite_125_percent.stl.
The wing gear profile follows batgearsL.STL (25 teeth, approximately 68.4 mm OD).
The bottom of the wall sits about 3.5 mm below the gear tips.

The input cranks seat directly on D-shafts. Axial retention is unspecified.

The motor is illustrated on a saddle over the rear wall with two external ties.
Its shaft passes over the top edge. The saddle, ties, 24 × 20 × 20 mm motor
is illustrative. The motor uses a matching 25-tooth gear. The gear tips sweep 34.2 mm from the input axis. The nearest surface of the
modeled continuous 6 mm shoulder shaft is only 32 mm from that same axis.
That is about 2.2 mm interference if the shaft crosses the gear plane. Check
the actual axial shaft arrangement and gear mesh before powering the mechanism.

Use three identical 36 mm standoffs for the 112% face and 15 mm eyes.
Each 5 mm tip locates in a blind 1.8 mm recess. Center the face on the
wall, dry-fit the feet, and cycle the real hardware before gluing.
""")
    (out / 'shaft_schedule.md').write_text('''# Preliminary shaft and spacer schedule

All lengths below describe the current visual envelope in mm, not approved cut
lengths. Each wing uses one of each. Actual collars, grooves, washers, bearing
seats, shaft locking, gear hubs, fits and supports are not finalized. Do not cut
to these values until the CAD assembly and hardware have been checked.

| Joint | Visual shaft length | Illustrated retention | Unresolved stack |
|---|---:|---|---|
| O input | 82.7 | D-shaft with direct-fit cranks | Axial retention and actual shaft length to verify. |
| A | 35.7 | Two schematic thin rings | About 16.3 between link faces; bearing protrusion and race spacers unresolved. |
| B | 21.7 | Two schematic thin rings | About 2.3 between link faces; bearing protrusion and race spacers unresolved. |
| S | 96.2 | Two schematic thin rings | Supports and shoulder piece must be located, and fixed/rotating bearing races resolved. |
| D | 35.7 | Two schematic thin rings | About 16.3 between link faces; bearing protrusion and race spacers unresolved. |
| E elbow | 123.7 | One 20 OD × 8 wide collar, one schematic thin ring | 99.3 between link faces; needs a supported carrier and separately designed race spacers. |
| Q | 21.7 | Two schematic thin rings | About 2.3 between link faces; bearing protrusion and race spacers unresolved. |

No idler shafts are required in the three-gear concept. The motor
shaft and coupling cannot be dimensioned until an actual motor is selected.
The gap values are between nominal 3.7 mm part faces, not spacer cut lengths:
the 3 mm bearings, their seating depths and contact surfaces must be known first.
Retaining-ring dimensions and groove geometry are placeholders; use a real
6 mm shaft retainer specification. Confirm collar and bearing clearances.
''')
    print('Wrote two-wing mockup concept; drive and full physical clearances unverified.')
