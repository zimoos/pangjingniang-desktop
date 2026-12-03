from pathlib import Path
import runpy,json,numpy as np
from rigkit.moc import Moc3,uv_of
from rigkit.config import Character
runpy.run_path('work/whale-live2d/build-whale.py')
from rigkit.rig import Rig
r=Path('work/whale-live2d');c=Character(r/'character/whale/character.json');meshes=json.loads((r/'character/whale/prepared/meshes.json').read_text())['meshes'];rig=Rig(c,[mm['name'] for mm in meshes]);mm=next(mm for mm in meshes if mm['name']=='Pose_Eat');m=Moc3.from_bytes((r/'actions-v2/build/runtime/Model.moc3').read_bytes());i=m['art_mesh.ids'].index('Pose_Eat');start=m['art_mesh.keyform_begin_indices'][i];nv=m['art_mesh.vertex_counts'][i];begins=m['art_mesh_keyform.keyform_position_begin_indices'];axes=[a for a in rig.axes['Pose_Eat'] if a not in ['ParamBodyAngleZ','ParamBreath']];errors=[]
for j,p in enumerate(rig.combos(axes)):
 pts,_=rig.apply('Pose_Eat',np.array(mm['vertices']),p,False);expected=uv_of(pts,rig.body_grid);b=begins[start+j];actual=np.array(m['keyform_position.xys'][b:b+nv*2]).reshape(-1,2);errors.append(float(abs(expected-actual).max()))
print('own axes',axes,'keyforms',len(errors),'max UV source deviation',max(errors));assert max(errors)<1e-6
