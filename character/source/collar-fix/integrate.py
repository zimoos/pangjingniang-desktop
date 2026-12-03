from pathlib import Path
from PIL import Image
import numpy as np,json,shutil
from rigkit.prepare import dilate_color,PAD
r=Path('work/whale-live2d');f=r/'collar-fix';old=np.array(Image.open(f/'before/Pose_Eat.png').convert('RGBA'));new=np.array(Image.open(f/'aligned.png').convert('RGBA'));yy,xx=np.indices(old.shape[:2]);mask=np.minimum.reduce([np.clip((xx-553)/8,0,1),np.clip((705-xx)/8,0,1),np.clip((yy-832)/8,0,1),np.clip((924-yy)/12,0,1)]).astype(float)
# Consume only the imagegen-edited neckline; preserve original hands, cookie and dress outside it.
oldf=old.astype(float)/255;newf=new.astype(float)/255;alpha=oldf[:,:,3]*(1-mask)+newf[:,:,3]*mask;rgb=oldf[:,:,:3]*oldf[:,:,3,None]*(1-mask[:,:,None])+newf[:,:,:3]*newf[:,:,3,None]*mask[:,:,None];rgb=np.divide(rgb,alpha[:,:,None],out=np.zeros_like(rgb),where=alpha[:,:,None]>0);merged=np.uint8(np.round(np.clip(np.dstack([rgb,alpha]),0,1)*255));merged[mask==0]=old[mask==0];Image.fromarray(merged).save(f/'Pose_Eat.png');assert np.array_equal(merged[mask==0],old[mask==0]);assert merged[875,620,3]==0
meshes=json.loads((r/'character/whale/prepared/meshes.json').read_text())['meshes'];m=next(x for x in meshes if x['name']=='Pose_Eat');x0,y0,x1,y1=m['crop'];v=np.array(m['vertices']);uv=np.array(m['uvs']);offset=np.round(uv[0]*4096-(v[0]-[x0,y0])).astype(int);ax,ay=offset;atlas=np.array(Image.open(f/'before/texture_00.png').convert('RGBA'));crop=dilate_color(merged[y0:y1,x0:x1]);atlas[ay-PAD:ay+crop.shape[0]+PAD,ax-PAD:ax+crop.shape[1]+PAD]=np.pad(crop,((PAD,PAD),(PAD,PAD),(0,0)),mode='edge');Image.fromarray(atlas).save(f/'texture_00.png')
print('Only local collar artwork changed; atlas slot',offset.tolist(),'transparent neck opening verified')
# Stage a full runtime without publishing before browser inspection.
shutil.copytree(r/'character/whale/build/runtime',f/'runtime',dirs_exist_ok=True)
for name in ['Model.moc3','texture_00.png']:shutil.copy2(f/name,f/'runtime'/name)
s=(r/'package-demo.py').read_text().replace("out=Path('outputs/whale-live2d')","out=Path('work/whale-live2d/collar-fix/preview')").replace("runtime=character/'build/runtime'","runtime=r/'collar-fix/runtime'");(f/'package-preview.py').write_text(s)
