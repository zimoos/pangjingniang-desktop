from pathlib import Path
from PIL import Image
import cv2,numpy as np,json,shutil
root=Path('work/whale-live2d');r=root/'actions-v2';layers=root/'art/whale/layers-st';gen=Path(__file__).with_name('generated')
files={'Pose_Akimbo':'Pose_Akimbo.png','Pose_Eat':'Pose_Eat.png','Work_Reference':'Work_Reference.png','Pose_Work':'Pose_Work.png','Work_Arms':'Work_Arms.png'}
arr={}
for n,f in files.items():
 shutil.copy2(gen/f,r/'generated'/f'{n}.png');arr[n]=np.array(Image.open(gen/f).convert('RGBA').resize((1254,1344),Image.Resampling.LANCZOS))
base=np.array(Image.open(layers/'parts/Body.png').convert('RGBA'));sift=cv2.SIFT_create(nfeatures=6000);reports=[]
def align(a,b,mask_a,mask_b,name):
 ka,da=sift.detectAndCompute(cv2.cvtColor(a,cv2.COLOR_RGBA2GRAY),mask_a);kb,db=sift.detectAndCompute(cv2.cvtColor(b,cv2.COLOR_RGBA2GRAY),mask_b)
 good=[m for m,n in cv2.BFMatcher().knnMatch(da,db,k=2) if m.distance<.72*n.distance]
 M,keep=cv2.estimateAffinePartial2D(np.float32([ka[m.queryIdx].pt for m in good]),np.float32([kb[m.trainIdx].pt for m in good]),method=cv2.RANSAC,ransacReprojThreshold=3)
 assert M is not None and keep.sum()>=4,(name,len(good));assert .6 < abs(M[0,0]) < 1.4,(name,M)
 reports.append({'name':name,'matches':len(good),'inliers':int(keep.sum()),'matrix':M.tolist()})
 return cv2.warpAffine(a,M,(1254,1344),flags=cv2.INTER_LANCZOS4)
mask=np.zeros((1344,1254),np.uint8);mask[850:1090,455:795]=255
for n in ['Pose_Akimbo','Pose_Eat','Work_Reference','Pose_Work']:
 arr[n]=align(arr[n],base,mask,mask,n)
 if n!='Work_Reference':Image.fromarray(arr[n]).save(layers/'parts'/f'{n}.png')
for side,sl in [('L',slice(0,627)),('R',slice(627,1254))]:
 a=arr['Work_Arms'].copy();side_mask=np.zeros((1344,1254),np.uint8);side_mask[:,sl]=255;a[:,:,3]=np.minimum(a[:,:,3],side_mask)
 b=arr['Work_Reference'];target=np.minimum(b[:,:,3],side_mask);target[:870]=0;target[1210:]=0
 aligned=align(a,b,a[:,:,3],target,'Work_Arm_'+side);Image.fromarray(aligned).save(layers/'parts'/f'Work_Arm_{side}.png')
(r/'registration.json').write_text(json.dumps(reports,indent=2));print(json.dumps(reports))
doc=json.loads((r/'before/layout.json').read_text())
for name,group in [('Pose_Akimbo','pose'),('Pose_Eat','pose'),('Pose_Work','pose'),('Work_Desk','body'),('Work_Arm_L','body'),('Work_Arm_R','body')]:doc['layers'].append({'name':name,'texture':f'parts/{name}.png','group':group,'visible':False})
(layers/'layout.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2))
c=json.loads((r/'before/character.json').read_text());c['poses']={'legacy_param':'ParamArmPose','layers':[[name,''] for name in ['Pose_Wave','Pose_Explain','Pose_Point','Pose_Akimbo','Pose_Eat','Pose_Work']],'priority':[]};(root/'character/whale/character.json').write_text(json.dumps(c,ensure_ascii=False,indent=2))
