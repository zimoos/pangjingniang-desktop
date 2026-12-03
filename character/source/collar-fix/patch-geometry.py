"""Resample only the eating pose's 42 keyforms; preserve the rest of the compiled MOC."""
from pathlib import Path
import runpy,json,numpy as np,struct
from rigkit.config import Character
from rigkit.moc import Moc3,uv_of
runpy.run_path('work/whale-live2d/build-whale.py')
from rigkit.rig import Rig
r=Path('work/whale-live2d');fix=r/'collar-fix';raw=(fix/'before/Model.moc3').read_bytes();m=Moc3.from_bytes(raw);c=Character(r/'character/whale/character.json');meshes=json.loads((r/'character/whale/prepared/meshes.json').read_text())['meshes'];rig=Rig(c,[x['name'] for x in meshes]);mm=next(x for x in meshes if x['name']=='Pose_Eat');i=m['art_mesh.ids'].index('Pose_Eat');start=m['art_mesh.keyform_begin_indices'][i];nv=m['art_mesh.vertex_counts'][i];posstarts=m['art_mesh_keyform.keyform_position_begin_indices'];axes=[a for a in rig.axes['Pose_Eat'] if a not in ['ParamBodyAngleZ','ParamBreath']];offset=m._sot_offsets[next(j for j,e in enumerate(m._layout) if e.name=='keyform_position.xys')+2];out=bytearray(raw)
for j,p in enumerate(rig.combos(axes)):
 pts,_=rig.apply('Pose_Eat',np.array(mm['vertices']),p,False);uv=uv_of(pts,rig.body_grid).ravel();assert len(uv)==nv*2;struct.pack_into('<'+'f'*len(uv),out,offset+4*posstarts[start+j],*uv)
(fix/'Model.moc3').write_bytes(out)
after=Moc3.from_bytes(out)
for key in m._sections:
 if key!='keyform_position.xys':assert m[key]==after[key],key
changed=np.flatnonzero(np.array(m['keyform_position.xys'])!=np.array(after['keyform_position.xys']));print('Only eating pose mesh keyforms changed:',len(changed),'floats')
pts=np.array([[580,860],[620,875],[660,895]],float)
for n in [-1,0,1]:
 v,_=rig._own(rig.layers['Pose_Eat'],pts,{'ParamNibble':n,'ParamArmPose':5},False);assert np.allclose(v,pts),v
print('Collar anchors stay fixed at every feeding extreme')
