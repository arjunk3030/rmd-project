"""Build the registered face, three-copy post and lightweight mesh for the mockup.

Input: python3 scripts/final_bat_face.py --larger-googly
"""
import json
from pathlib import Path
import struct

import cv2
import numpy as np
from scipy.spatial import Delaunay, cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'outputs/bat_face'
RECORD = np.dtype([('normal', '<f4', 3), ('xyz', '<f4', (3,3)), ('attr', '<u2')])
centers = np.array([[-6.5, 46.5], [6.5, 46.5], [0, 13]])
depth = 1.8
gap = 36
# (height above wall, radius), including a flat registration shoulder and glue allowance.
profile = [(0,5), (1.6,5), (3.6,3), (gap-2.5,3), (gap-1,4), (gap,4),
           (gap,2.5), (gap+1.35,2.5), (gap+1.6,2.25)]
angle = np.arange(96)*2*np.pi/96
unit = np.column_stack((np.cos(angle),np.sin(angle)))

def ring(center, radius, z):
    return np.column_stack((center+radius*unit,np.full(len(unit),z)))

def sides(a,b):
    c,d=np.roll(a,-1,axis=0),np.roll(b,-1,axis=0)
    return np.concatenate((np.stack((a,c,d),axis=1),np.stack((a,d,b),axis=1)))

def cap(loop):
    return np.stack((np.tile(loop.mean(axis=0),(len(loop),1)),loop,np.roll(loop,-1,axis=0)),axis=1)

def write_solid(name, triangles):
    triangles = triangles.astype('<f4')
    normals = np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
    lengths = np.linalg.norm(normals,axis=1)
    assert lengths.min() > 1e-9
    records = np.zeros(len(triangles),dtype=RECORD)
    records['normal'], records['xyz'] = normals/lengths[:,None],triangles
    path=OUT/name
    with path.open('wb') as stream:
        stream.write(name.encode().ljust(80)+struct.pack('<I',len(records)))
        records.tofile(stream)
    mesh=np.fromfile(path,dtype=RECORD,offset=84)['xyz']
    points,idx=np.unique(mesh.reshape(-1,3),axis=0,return_inverse=True)
    idx=idx.reshape(-1,3)
    edges=np.vstack((idx[:,[0,1]],idx[:,[1,2]],idx[:,[2,0]]))
    directed, counts=np.unique(edges,axis=0,return_counts=True)
    assert counts.max()==1 and np.array_equal(directed,np.unique(edges[:,::-1],axis=0))
    assert connected_components(coo_matrix((counts,directed.T),shape=(len(points),)*2),directed=False)[0]==1
    assert np.sum(mesh[:,0]*normals)>0
    return mesh

rings=[ring([0,0],radius,z) for z,radius in profile]
write_solid('bat_standoff_36mm.stl',np.concatenate([cap(rings[0])[:,::-1],
            *(sides(a,b) for a,b in zip(rings,rings[1:])),cap(rings[-1])]))

base=np.fromfile(OUT/'bat_face_112pct_15mm_googly.stl',dtype=RECORD,offset=84)['xyz']
flat=(base[:,:,2]==0).all(axis=1)
side=base[(base[:,:,2]==0).any(axis=1) & ~flat]
# Trace the exact perimeter shared by the existing side wall and replacement back.
next_point={}
for triangle in side:
    edge=triangle[triangle[:,2]==0]
    if len(edge)==2:
        for i in range(3):
            a,b=triangle[[i,(i+1)%3]]
            if a[2]==b[2]==0:
                next_point[tuple(a[:2])]=tuple(b[:2])
start=next(iter(next_point))
outline=[start]
while next_point[outline[-1]]!=start:
    outline.append(next_point[outline[-1]])
assert len(outline)==len(next_point)
outline=np.array(outline)
openings=[ring(c,2.85,0) for c in centers]
floors=[ring(c,2.7,depth) for c in centers]
back=np.vstack((np.column_stack((outline,np.zeros(len(outline)))),*openings))
def interior(pts, poly):
    contour=poly.astype('float32')
    return np.array([cv2.pointPolygonTest(contour,tuple(p),False)>0 for p in pts])
# Use a ring of interior support points to preserve the circular cavity boundaries.
supports=np.vstack([ring(c,3.4,0) for c in centers])
back=np.vstack((back,supports,base[flat][:,0,:][::67]))
keep=np.ones(len(back),bool)
for c in centers:
    keep &= np.linalg.norm(back[:,:2]-c,axis=1)>2.8499
back=np.unique(back[keep],axis=0)
idx=Delaunay(back[:,:2]).simplices
mid=back[idx,:2].mean(axis=1)
keep=interior(mid,outline)
for op in openings:
    keep &= ~interior(mid,op[:,:2])
rear_pieces=[back[idx[keep]][:,::-1]]
for lip,floor in zip(openings,floors):
    rear_pieces.extend((sides(lip,floor)[:,::-1],cap(floor)[:,::-1]))
mounted=write_solid('bat_face_112pct_15mm_mounted.stl',np.concatenate([base[~flat],*rear_pieces]))
# Minimum thickness above sockets, including triangles intersecting their neighborhoods.
for c in centers:
    front=base[np.all(base[:,:,2]>0,axis=1)]
    nearby=front[np.min(np.linalg.norm(front[:,:,:2]-c,axis=2),axis=1)<3.6]
    roof=nearby[:,:,2].min()-depth
    assert roof>2
    print('Face thickness remaining over pocket (mm):',round(float(roof),2))

# A coarse relief sampled from the print keeps the existing canvas viewer interactive.
front_vertices=np.unique(base[base[:,:,2]>0],axis=0)
tree=cKDTree(front_vertices[:,:2])
gx,gy=np.meshgrid(np.arange(-32,32,1.9),np.arange(0,71,1.9))
grid=np.column_stack((gx.ravel(),gy.ravel()))
grid=grid[interior(grid,outline)]
border=outline[::3]
xy=np.vstack((border,grid))
top=np.column_stack((xy,front_vertices[tree.query(xy)[1],2]))
idx=Delaunay(xy).simplices
idx=idx[interior(xy[idx].mean(axis=1),border)]
settings=dict(vertices=top.round(2).tolist(),facets=idx.tolist(),border=len(border),
              post_centers=centers.tolist(),post_profile=profile,gap=gap,
              height=round(float(base[:,:,1].max()),4),
              eyes=[[-11.48,35.896,12.096],[11.48,35.896,12.096]])
(ROOT/'config/presentation/mounted_face.json').write_text(json.dumps(settings,separators=(',',':'))+'\n')
