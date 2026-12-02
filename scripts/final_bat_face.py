"""Single-piece bat relief, in mm, using the existing face mounting outline."""
import argparse
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

import cv2
import numpy as np
from matplotlib.path import Path as Outline
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import Delaunay, cKDTree

OUT = Path(__file__).resolve().parents[1] / 'outputs/bat_face'
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--googly', action='store_true', help='Make seats for 12 mm adhesive eyes')
parser.add_argument('--larger-googly', action='store_true', help='112% head with seats for 15 mm eyes')
args = parser.parse_args()
googly = args.googly or args.larger_googly
scale = 1.12 if args.larger_googly else 1.0
eye_diameter = 15 if args.larger_googly else 12
name = 'bat_face_final_12mm_googly' if googly else 'bat_face_final'
eye_centers = np.array([[-10.25, 32.05], [10.25, 32.05]])
if args.larger_googly:
    name = 'bat_face_112pct_15mm_googly'
seat_radius = (eye_diameter + .6) / (2 * scale)
seat_z = 10.8
template = ET.parse(OUT / 'mounting_template_1to1.svg')
polygon = template.find('{http://www.w3.org/2000/svg}polygon')
outline = np.array([p.split(',') for p in polygon.attrib['points'].split()], float)
outline = np.unique(np.round((outline - [71.35, 77]) * [1, -1], 3), axis=0,
                    return_index=True)
# Preserve perimeter ordering while discarding the repeated closing point.
outline = outline[0][np.argsort(outline[1])]
spacing = .23
gx, gy = np.meshgrid(np.arange(-29, 29, spacing), np.arange(0, 64, spacing))
grid = np.column_stack((gx.ravel(), gy.ravel()))
boundary = Outline(outline)
grid = grid[boundary.contains_points(grid)]
grid = grid[cKDTree(outline).query(grid)[0] > .55]
xy = np.vstack((outline, grid))
if googly:
    # Explicit concentric loops give the adhesive base a circular, flat landing.
    theta = np.arange(128) * (2*np.pi/128)
    circle = np.column_stack((np.cos(theta), np.sin(theta)))
    for center in eye_centers:
        xy = xy[np.linalg.norm(xy-center, axis=1) > seat_radius + .85]
        xy = np.vstack((xy, center, center+seat_radius*circle,
                        center+(seat_radius+.4)*circle, center+(seat_radius+.7)*circle))
faces = Delaunay(xy).simplices
faces = faces[boundary.contains_points(xy[faces].mean(axis=1))]
x, y = xy.T
u = abs(x)


def sigmoid(t):
    return 1 / (1 + np.exp(-np.clip(t, -50, 50)))


def gaussian(a, b, rx, ry):
    return np.exp(-((a/rx)**2 + (b/ry)**2))


# Sample a continuous sculpt. Each feature fades into the tissue below it.
contour = outline.astype('float32')
edge_dist = np.array([max(0., cv2.pointPolygonTest(contour, tuple(point), True))
                      for point in xy])
bevel = 1 - np.exp(-edge_dist / 1.6)
h = 2.0 + bevel * 1.35
sculpt = 8.7 * gaussian(x, y-25.4, 22.6, 19.5)
sculpt += 1.85 * gaussian(u-13.0, y-20, 7, 6)
sculpt += 1.2 * gaussian(x, y-9, 10, 4.8)

# Tapered pinnae, a raised outer fold and a cartilage fold rising from the root.
ear_x = (u-20.3)*.924 - (y-49)*.382
ear_y = (u-20.3)*.382 + (y-49)*.924
ear_width = 5.6 - .85*np.tanh(ear_y/7)
ear_radius = np.hypot(ear_x/ear_width, ear_y/13.3)
sculpt += 2.95 * np.exp(-((ear_radius-.82)/.245)**2)
sculpt += 1.1 * gaussian(ear_x+1, ear_y+8, 5, 7)
sculpt += 1.7 * gaussian(ear_x+1.6+.12*ear_y, ear_y+6.8, 1.55, 4.8)
sculpt -= .55 * gaussian(ear_x-.8, ear_y-1.6, 2.2, 7)

# Soft orbital pads and lids. Bias the iris toward the nose and lift both
# catchlights toward the same light source.
ex = u-10.25
ey = y-32.05-.15*ex
er = np.hypot(ex/7.2, ey/7.9)
sculpt += 1.75 * gaussian(ex, ey, 8.8, 8.6)
sculpt += 2.65 * np.exp(-(er/.86)**4)
sculpt -= .78 * np.exp(-((er-1)/.145)**2)
sculpt += 1.05 * np.exp(-((er-1.12)/.22)**2)*sigmoid((ey+.7)/1.65)
iris = np.hypot((ex+.82)/4.15, (ey+.12)/5.25)
sculpt += 1.85 * np.exp(-(iris/.98)**6)
sculpt -= .44 * np.exp(-((iris-1.11)/.15)**2)
sculpt += 1.12 * np.exp(-(((x-np.sign(x)*9.43+1.58)/1.27)**2 + ((y-34.15)/1.38)**2)**1.7)

# A scooped, smiling mouth with rounded lip corners and enamel tapering
# toward the two fang tips. The muzzle overlaps the fang roots.
mx = x/10.0
top = 16.45 + 2.05*mx**2
bottom = 10.65 + 7.45*mx**2
mouth = sigmoid((top-y)/.54)*sigmoid((y-bottom)/.58)*sigmoid((1-abs(mx))/.055)
sculpt -= 3.05*mouth
sculpt += .65 * np.exp(-((y-bottom+.7)/1.05)**2)*np.exp(-(mx/.8)**6)
fw = .43 + 1.15 * sigmoid((y-14.85)/1.04)
fang = np.exp(-((u-6.25-.19*(y-14.8))/fw)**4)
sculpt += 3.28*fang*sigmoid((y-12.55)/.38)*sigmoid((17.8-y)/.57)
sculpt += 1.95*gaussian(u-4.6, y-19.8-.12*(u-4.6), 5.1, 3.0)
sculpt -= .52*gaussian(u-10.4, y-18.55, 1.25, 1.15)

# The nose leaf narrows into the bridge, above a horseshoe and two nares.
lw = 1.18 + 2.25*sigmoid((27.8-y)/1.85)
sculpt += 3.40 * gaussian(x, y-26.4, lw, 4.95)
sculpt += 3.45 * np.exp(-((x/5.65)**2+((y-23.25)/2.9)**2)**1.45)
sculpt += .60*gaussian(x, y-27.5, 1.05, 3.8)
sculpt -= 2.35*gaussian(u-3.12, y-23.35-.34*(u-3.12), 1.32, .96)
h += sculpt * (1 - np.exp(-edge_dist/1.9))

if googly:
    radius = np.hypot(u-10.25, y-32.05)
    ramp = np.clip((radius-seat_radius)/.4, 0, 1)
    socket_height = seat_z + 1.1*ramp
    blend = np.clip((radius-seat_radius-.4)/1.6, 0, 1)
    blend = blend**2*(3-2*blend)
    h = socket_height*(1-blend) + h*blend

# Close the relief with a planar back that shares its perimeter vertices.
front = np.column_stack((xy, h))
directed = np.vstack((faces[:, [0,1]], faces[:, [1,2]], faces[:, [2,0]]))
_, inverse, counts = np.unique(np.sort(directed, axis=1), axis=0,
                               return_inverse=True, return_counts=True)
rim, nxt = directed[counts[inverse] == 1].T
base_offset = len(xy)
back = np.column_stack((xy, np.zeros(len(xy))))
points = np.vstack((front, back))
indices = np.vstack((faces, faces[:, ::-1]+base_offset,
                     np.column_stack((rim+base_offset,nxt+base_offset,nxt)),
                     np.column_stack((rim+base_offset,nxt,rim))))
tri = (points[indices]*scale).astype('<f4')
normal = np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
length = np.linalg.norm(normal,axis=1)
assert length.min() > 1e-8
normal /= length[:,None]
record = np.dtype([('normal','<f4',3),('triangle','<f4',(3,3)),('attr','<u2')])
data = np.zeros(len(tri), dtype=record)
data['normal'], data['triangle'] = normal, tri
file = OUT / (name+'.stl')
with file.open('wb') as f:
    f.write(b'One-piece cartoon bat face, mm'.ljust(80))
    f.write(struct.pack('<I',len(tri)))
    data.tofile(f)

# Verify edge pairing, winding, connectivity and volume on the serialized surface.
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
tri = np.fromfile(file,dtype=record,offset=84)['triangle'].astype(float)
vertices, index = np.unique(tri.reshape(-1,3),axis=0,return_inverse=True)
index = index.reshape(-1,3)
edges = np.vstack([index[:,[0,1]], index[:,[1,2]], index[:,[2,0]]])
order = edges[:,0] < edges[:,1]
assert np.array_equal(np.unique(edges[order],axis=0,return_counts=True)[1], np.ones(order.sum()))
assert np.array_equal(np.unique(edges[order],axis=0), np.unique(edges[~order,::-1],axis=0))
assert order.sum()*2 == len(edges)
graph = coo_matrix((np.ones(len(edges)),edges.T),shape=(len(vertices),)*2)
assert connected_components(graph,directed=False)[0] == 1
assert (tri[:,0]*np.cross(tri[:,1],tri[:,2])).sum() > 0
print('Closed solid, dimensions (mm):',np.ptp(vertices,axis=0))

if googly:
    for center in eye_centers*scale:
        ring = vertices[np.isclose(np.linalg.norm(vertices[:,:2]-center, axis=1),
                                   seat_radius*scale, atol=.00001) & (vertices[:,2]>0)]
        assert len(ring) == 128 and np.allclose(ring[:,2], seat_z*scale)
        # A nominal eye must fit inside even the narrowest chord of this polygon.
        assert seat_radius*scale*np.cos(np.pi/len(ring)) > eye_diameter/2
        floor = tri[np.all(np.isclose(tri[:,:,2], seat_z*scale), axis=1)
                    & (np.linalg.norm(tri[:,:,:2].mean(axis=1)-center, axis=1)<seat_radius*scale)]
        area = np.cross(floor[:,1]-floor[:,0], floor[:,2]-floor[:,0])[:,2].sum()/2
        assert np.isclose(area, 64*(seat_radius*scale)**2*np.sin(2*np.pi/128))
    print(f'Both flat {2*seat_radius*scale:.1f} mm eye seats verified')

# Shade the delivered triangles in a front and a three-quarter view.
views=[]
light=np.array([-.46,.55,.70])
for angle in (0,32):
    a=np.radians(angle)
    screen=np.stack((tri[:,:,0]*np.cos(a)-tri[:,:,2]*np.sin(a),-tri[:,:,1]),axis=-1)
    depth=tri[:,:,0]*np.sin(a)+tri[:,:,2]*np.cos(a)
    mid=(screen.max(axis=(0,1))+screen.min(axis=(0,1)))/2
    screen=np.round((screen-mid)*(23/scale)+[720,808]).astype('int32')
    rgb=np.full((1616,1440,3),[243,239,231],np.uint8)
    illumination=np.maximum(normal@light,0)
    colors=np.clip(np.array([40,37,50])+illumination[:,None]*[114,109,124],0,255).astype(int).tolist()
    for i in depth.mean(axis=1).argsort():
        cv2.fillConvexPoly(rgb,screen[i],colors[i])
    views.append(rgb)
Image.fromarray(np.hstack(views)).resize((1152,646),Image.Resampling.LANCZOS).save(OUT/(name+'_preview.png'))


if googly:
    raise SystemExit(0)

# Front elevation with the actual wall hole layout and equal margins around the head.
wall_w, wall_h = 142.7, 77.7
width, height, _ = np.ptp(vertices, axis=0)
chin = (wall_h-height)/2
px = 9
margin = 48
origin = np.array([margin, margin+wall_h*px])
def wall_pixel(xy_mm):
    return np.round(origin + np.asarray(xy_mm)*[px,-px]).astype(int)

canvas = Image.new('RGB',(round(wall_w*px)+2*margin,round(wall_h*px)+2*margin),
                   (247,245,240))
draw = ImageDraw.Draw(canvas)
wall_box = [tuple(wall_pixel((0,wall_h))), tuple(wall_pixel((wall_w,0)))]
draw.rectangle(wall_box, fill=(211,204,192), outline=(145,139,129), width=2)
face_origin = [wall_w/2, chin]
holes = template.findall('.//{http://www.w3.org/2000/svg}circle')
assert len(holes) == 4
for hole in holes:
    center = np.array([float(hole.get('cx')), 92-float(hole.get('cy'))])
    radius = float(hole.get('r'))
    low = wall_pixel(center + [-radius,radius])
    high = wall_pixel(center + [radius,-radius])
    draw.ellipse([tuple(low),tuple(high)],fill=(247,245,240),outline=(141,133,121),width=2)
    distance = -cv2.pointPolygonTest(contour,tuple(center-face_origin),True)-radius
    print('Static distance to hole edge (mm):', round(distance,2))
mask = Image.new('L',canvas.size)
mask_draw = ImageDraw.Draw(mask)
mask_draw.polygon([tuple(v) for v in wall_pixel(outline+face_origin)+[3,5]],fill=100)
canvas.paste((71,57,58),(0,0,canvas.width,canvas.height),mask.filter(ImageFilter.GaussianBlur(5)))
# Render front-facing facets directly at the same pixels/mm as the wall.
wall_image = np.array(canvas)
screen = wall_pixel(tri[:,:,:2]+face_origin)
for i in np.flatnonzero(normal[:,2] > 0):
    cv2.fillConvexPoly(wall_image,screen[i],colors[i])
Image.fromarray(wall_image).resize((1037,597), Image.Resampling.LANCZOS).save(OUT/'bat_face_centered_on_wall.png')
