"""Whale model: parameter-controlled blush and mutually exclusive action poses.
Work hands and keyboard are separate drawables. Tiny joint motion is continuous.
"""
import sys,numpy as np
import rigkit.rig as rigmod
from rigkit.rig import Rig,_rotate
from rigkit.build import build
rigmod.LEGACY_POSE_KEYS=[0.]+[v for i in range(6) for v in (i+.49,i+.5)]+[6.]
original_own=Rig._own;original_params=Rig._params;original_axes=Rig._axes

def params(self):return original_params(self)+[('ParamWorkTap',[-1.,0.,1.],0.),('ParamNibble',[-1.,0.,1.],0.)]
def axes(self,L):
 a=original_axes(self,L)
 if L.name.startswith('Work_Arm_'):a+=['ParamWorkTap']
 if L.name=='Pose_Eat':a+=['ParamNibble']
 return a

def own(self,L,vertices,p,visible):
 v,op=original_own(self,L,vertices,p,visible)
 if L.role=='cheek':op=1.
 if L.name.startswith('Work_'):
  op=float(int(np.clip(np.floor(self._pose(p)+.5),0,6))==6)
  if L.name.startswith('Work_Arm_'):
   left=L.name.endswith('_L');pivot=np.array([465.,945.] if left else [780.,945.]);v=_rotate(v,p.get('ParamWorkTap',0)*(1.35 if left else -1.35),pivot)
 if L.name=='Pose_Eat':
  # Small forearm feeding motion, feathered into the elbow; the torso stays put.
  amount=p.get('ParamNibble',0)
  def smooth(x):
   q=np.clip(x,0,1);return q*q*(3-2*q)
  # Exclude the fixed neckline/chest. Only the raised forearm/cookie region moves.
  collar=1-smooth((v[:,0]-510)/60)*smooth((v[:,1]-790)/60)
  w=np.clip((1040-v[:,1])/130,0,1)*np.clip((770-v[:,0])/100,0,1)*collar
  rot=_rotate(v,amount*8.0,np.array([405.,1030.]));v=v+(rot-v)*w[:,None]*.25
 return v,op
Rig._params=params;Rig._axes=axes;Rig._own=own
if __name__=='__main__':build(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else None)
