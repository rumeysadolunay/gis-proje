"""
Derives the georeference of lstson.png (no world file supplied) by fitting
its footprint to the georeferenced rendered LST raster lst2.tif (EPSG:3857)
from the same QGIS project, in EPSG:32635. Prints IoU and the fitted affine;
the result is stored as constants in prepare_data.py.

Usage: python scripts/register_lst.py path/to/lst2.tif path/to/lstson.png
lst2.tif (143 MB) is not stored in the repository because of GitHub's 100 MB limit.
"""
import sys
import rasterio, numpy as np
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine
from PIL import Image
from pyproj import Transformer
r=rasterio.open(sys.argv[1]); A=r.read(4); valid=(A>0).astype(np.uint8)
P=np.array(Image.open(sys.argv[2]))
pm=(P[...,:3].min(-1)<245)
H,W=pm.shape
# initial: bbox fit in 32635
tr=Transformer.from_crs(3857,32635,always_xy=True)
T=r.transform; ys,xs=np.where(valid)
X,Y=tr.transform(T.c+(xs+.5)*T.a, T.f+(ys+.5)*T.e)
x0,x1,y0,y1=X.min(),X.max(),Y.min(),Y.max()
py,px=np.where(pm)
s=((x1-x0)/(px.max()-px.min())+(y1-y0)/(py.max()-py.min()))/2
ulx=x0-px.min()*s; uly=y1+py.min()*s
def iou(ulx,uly,sx,sy,f=4):
    h,w=H//f,W//f
    dst=np.zeros((h,w),np.uint8)
    reproject(valid,dst,src_transform=T,src_crs=r.crs,dst_transform=Affine(sx*f,0,ulx,0,-sy*f,uly),dst_crs='EPSG:32635',resampling=Resampling.nearest)
    p=pm[f//2::f,f//2::f][:h,:w]; d=dst.astype(bool)
    return (p&d).sum()/(p|d).sum()
best=(iou(ulx,uly,s,s),ulx,uly,s,s); print(best)
for step,fac in [(2*s,4),(s/2,2),(s/8,1)]:
  improved=True
  while improved:
    improved=False
    b=best
    for dx in (-step,0,step):
      for dy in (-step,0,step):
        for ds in (-s*0.002*step/s*4,0,s*0.002*step/s*4):
          v=iou(b[1]+dx,b[2]+dy,b[3]+ds,b[4]+ds,fac)
          if v>best[0]+1e-6: best=(v,b[1]+dx,b[2]+dy,b[3]+ds,b[4]+ds); improved=True
    print(step,fac,best)
# check separate sx sy at fine
v,ulx,uly,sx,sy=best
for dsy in (-0.001,0,0.001):
    print('sy*',1+dsy,iou(ulx,uly,sx,sy*(1+dsy),1))
print('RESULT ulx, uly, sx, sy =', ulx, uly, sx, sy)
