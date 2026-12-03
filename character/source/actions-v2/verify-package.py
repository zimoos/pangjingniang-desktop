from pathlib import Path
import json,hashlib,re,base64
from rigkit.moc import Moc3
from rigkit.preview import flips
out=Path('outputs/whale-live2d');m=Moc3.from_bytes((out/'runtime/Model.moc3').read_bytes());valid=set(m['parameter.ids']);rows=[]
for folder in [out/'runtime',out/'vts/whale_vts']:
 manifest=json.loads((folder/'Model.model3.json').read_text());refs=manifest['FileReferences'];assert (folder/refs['Moc']).is_file()
 for path in refs['Textures']:assert (folder/path).is_file()
 for key in ['Physics','Pose','DisplayInfo']:
  if key in refs:assert (folder/refs[key]).is_file()
 for expression in refs.get('Expressions',[]):
  d=json.loads((folder/expression['File']).read_text());assert all(p['Id'] in valid for p in d['Parameters'])
 for clip in refs['Motions']['Actions']:
  d=json.loads((folder/clip['File']).read_text());meta=d['Meta'];curves=d['Curves'];assert meta['CurveCount']==len(curves);segments=0;points=0
  for c in curves:
   assert c['Id'] in valid,c['Id'];s=c['Segments'];assert (len(s)-2)%3==0;segments+=(len(s)-2)//3;points+=(len(s)-2)//3+1;assert s[0]==0 and s[-2]==6 and s[1]==s[-1]
   assert all(s[i]==0 for i in range(2,len(s),3));assert all(s[i]>s[i-3] for i in range(6,len(s),3))
   if c['Id']=='ParamArmPose':assert len(set([s[1]]+s[4::3]))==1
  assert meta['TotalSegmentCount']==segments and meta['TotalPointCount']==points
  rows.append({'folder':str(folder),'motion':clip['File'],'curves':len(curves),'duration':meta['Duration'],'loop':meta['Loop']})
html=(out/'index.html').read_text();encoded=re.search(r'"moc":\s*"([A-Za-z0-9+/=]+)"',html).group(1);binary=base64.b64decode(encoded);assert binary==(out/'runtime/Model.moc3').read_bytes()==(out/'vts/whale_vts/Model.moc3').read_bytes()
folded,worst=flips(out/'runtime');assert folded==0,(folded,worst)
report={'model_sha256':hashlib.sha256(binary).hexdigest(),'native_random_samples':600,'folded_triangles':folded,'motion_validation':rows,'web_and_native_models_identical':True}
(out/'verification/actions/package-check.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
