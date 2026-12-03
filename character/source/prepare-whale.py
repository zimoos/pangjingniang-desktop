"""Use max-rect packing to retain a single 4096px texture as poses grow."""
import sys,numpy as np
from pathlib import Path
import rigkit.prepare as prep

def pack(entries):
 N=prep.ATLAS;P=prep.PAD;free=[(0,0,N,N)];placed={};atlas=np.zeros((N,N,4),np.uint8)
 area=sum((e['rgba'].shape[0]+2*P)*(e['rgba'].shape[1]+2*P) for e in entries);print('packed area',area,'capacity',N*N,flush=True)
 for e in sorted(entries,key=lambda e:-max(e['rgba'].shape[:2])):
  h,w=e['rgba'].shape[:2];rw,rh=w+2*P,h+2*P
  fits=[(min(fw-rw,fh-rh),max(fw-rw,fh-rh),fx,fy) for fx,fy,fw,fh in free if rw<=fw and rh<=fh]
  if not fits:raise RuntimeError('No atlas slot for '+e['name'])
  _,_,x,y=min(fits);new=[]
  for fx,fy,fw,fh in free:
   if x>=fx+fw or x+rw<=fx or y>=fy+fh or y+rh<=fy:new.append((fx,fy,fw,fh));continue
   if x>fx:new.append((fx,fy,x-fx,fh))
   if x+rw<fx+fw:new.append((x+rw,fy,fx+fw-x-rw,fh))
   if y>fy:new.append((fx,fy,fw,y-fy))
   if y+rh<fy+fh:new.append((fx,y+rh,fw,fy+fh-y-rh))
  free=[a for i,a in enumerate(new) if not any(i!=j and a[0]>=b[0] and a[1]>=b[1] and a[0]+a[2]<=b[0]+b[2] and a[1]+a[3]<=b[1]+b[3] and (a!=b or i>j) for j,b in enumerate(new))]
  atlas[y:y+rh,x:x+rw]=np.pad(e['rgba'],((P,P),(P,P),(0,0)),mode='edge');placed[e['name']]=(x+P,y+P)
 return atlas,placed
prep.pack=pack
prep.prepare(sys.argv[1])
