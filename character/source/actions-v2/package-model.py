from pathlib import Path
import json,shutil
r=Path('work/whale-live2d');a=r/'actions-v2';c=r/'character/whale';runtime=c/'build/runtime';vts=c/'vts/whale_vts'
shutil.copytree(a/'build/runtime',runtime,dirs_exist_ok=True)
for n in ['Model.moc3','texture_00.png','Model.cdi3.json']:shutil.copy2(runtime/n,vts/n)
expressions={'smile':{'ParamEyeSmile':1},'surprise':{'ParamMouthVariant':1},'angry':{'ParamBrowForm':-1},'troubled':{'ParamBrowForm':1},'wave':{'ParamArmPose':1},'explain':{'ParamArmPose':2},'point':{'ParamArmPose':3},'blush':{'ParamCheek':.85},'talk':{'ParamArmPose':2,'ParamMouthOpenY':.45},'scold':{'ParamArmPose':4,'ParamBrowForm':-1,'ParamCheek':.3},'eat':{'ParamArmPose':5,'ParamNibble':-1},'dizzy':{'ParamArmPose':0,'ParamAngleZ':16,'ParamMouthVariant':1},'sleep':{'ParamArmPose':0,'ParamEyeLOpen':0,'ParamEyeROpen':0,'ParamAngleY':-12,'ParamAngleZ':13},'work':{'ParamArmPose':6,'ParamAngleY':-7}}
for name,vals in expressions.items():
 d={'Type':'Live2D Expression','FadeInTime':0 if 'ParamArmPose' in vals else .3,'FadeOutTime':0 if 'ParamArmPose' in vals else .3,'Parameters':[{'Id':k,'Value':v,'Blend':'Overwrite'} for k,v in vals.items()]};(vts/f'{name}.exp3.json').write_text(json.dumps(d,indent=2))
for folder in [runtime,vts]:
 shutil.copytree(a/'motions',folder/'motions',dirs_exist_ok=True)
 p=folder/'Model.model3.json';d=json.loads(p.read_text());d['FileReferences']['Motions']={'Actions':[{'File':f'motions/{name}.motion3.json'} for name in ['talk','scold','eat','dizzy','sleep','work']]}
 if folder==vts:d['FileReferences']['Expressions']=[{'Name':name,'File':f'{name}.exp3.json'} for name in expressions]
 p.write_text(json.dumps(d,indent=2))
print('Runtime, VTS expressions and motions synchronized')
