"""Integrate imagegen-cleaned transparent sprites into existing Cubism UV slots.
No semantic segmentation or color-key extraction: transparency comes from imagegen.
Keep every mesh/parameter and all unrelated atlas regions unchanged.
"""
from pathlib import Path
import json,shutil
import numpy as np
from PIL import Image
from rigkit.prepare import dilate_color
root=Path('work/whale-live2d'); task=root/'hand-repair'; char=root/'character/whale'
meshes=json.loads((char/'prepared/meshes.json').read_text()); atlas=np.array(Image.open(char/'build/runtime/texture_00.png').convert('RGBA'))
parts=task/'clean-parts';parts.mkdir(exist_ok=True)
report=[]
for m in meshes['meshes']:
 src=task/'generated'/f"{m['name']}.png"
 if not src.exists():continue
 im=Image.open(src).convert('RGBA').resize(tuple(meshes['canvas']),Image.Resampling.LANCZOS)
 im.save(parts/src.name)
 rgba=np.array(im); x0,y0,x1,y1=m['crop'];crop=rgba[y0:y1,x0:x1].copy();padded=dilate_color(crop);crop[crop[:,:,3]==0,:3]=padded[crop[:,:,3]==0,:3]
 ax,ay=np.rint(np.array(m['uvs'][0])*meshes['atlas']-np.array(m['vertices'][0])+[x0,y0]).astype(int)
 h,w=crop.shape[:2];atlas[ay-4:ay+h+4,ax-4:ax+w+4]=np.pad(crop,((4,4),(4,4),(0,0)),mode='edge')
 outside=rgba[:,:,3].copy();outside[y0:y1,x0:x1]=0
 report.append({'name':m['name'],'atlas':[int(ax),int(ay)],'pixels_outside_old_mesh':int((outside>32).sum())})
shutil.copytree(char/'build/runtime',task/'runtime',dirs_exist_ok=True)
Image.fromarray(atlas).save(task/'runtime/texture_00.png')
(task/'integration.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
