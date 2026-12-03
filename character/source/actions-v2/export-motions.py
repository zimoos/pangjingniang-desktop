"""Bake the browser's verified parameter animation to portable Cubism motion3 clips."""
from pathlib import Path
import json,shutil
r=Path('work/whale-live2d/actions-v2');samples=json.loads((r/'motion-samples.json').read_text());motiondir=r/'motions';motiondir.mkdir(exist_ok=True)
valid={p['Id'] for p in json.loads((r/'build/runtime/Model.cdi3.json').read_text())['Parameters']}
for name,frames in samples.items():
 curves=[];segments=0;points=0
 for key in frames[0]:
  if key not in valid:continue
  values=[f[key] for f in frames]
  if key!='ParamArmPose':
   for i in range(len(values)-13,len(values)):
    w=(i-(len(values)-13))/12;values[i]=values[i]*(1-w)+values[0]*w
  s=[0.,round(values[0],6)]
  for i,value in enumerate(values[1:],1):s +=[0,round(i/30,6),round(value,6)]
  c={'Target':'Parameter','Id':key,'Segments':s}
  if key=='ParamArmPose':c['FadeInTime']=0;c['FadeOutTime']=0
  curves.append(c);segments+=len(values)-1;points+=len(values)
 d={'Version':3,'Meta':{'Duration':6.,'Fps':30.,'Loop':True,'AreBeziersRestricted':True,'CurveCount':len(curves),'TotalSegmentCount':segments,'TotalPointCount':points,'UserDataCount':0,'TotalUserDataSize':0},'FadeInTime':.25,'FadeOutTime':.25,'Curves':curves,'UserData':[]}
 (motiondir/f'{name}.motion3.json').write_text(json.dumps(d,separators=(',',':')))
print('Exported six parameter motion clips')
