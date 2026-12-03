"""Place imagegen's occluded-hair inpaint behind original hair pixels."""
from pathlib import Path
import cv2,numpy as np,json
from PIL import Image,ImageFilter,ImageDraw
r=Path('work/whale-live2d/hand-repair');old=np.array(Image.open('outputs/whale-live2d/layers/parts/Hair_Back.png').convert('RGBA'));new=np.array(Image.open(r/'generated/back-hair-inpaint.png').convert('RGBA'))
sift=cv2.SIFT_create(nfeatures=6000)
mask=old[:,:,3].copy();mask[950:]=0
ka,da=sift.detectAndCompute(cv2.cvtColor(old,cv2.COLOR_RGBA2GRAY),mask);kb,db=sift.detectAndCompute(cv2.cvtColor(new,cv2.COLOR_RGBA2GRAY),new[:,:,3])
matches=cv2.BFMatcher().knnMatch(db,da,k=2);good=[a for a,b in matches if a.distance<.7*b.distance]
src=np.float32([kb[m.queryIdx].pt for m in good]);dst=np.float32([ka[m.trainIdx].pt for m in good]);M,keep=cv2.estimateAffinePartial2D(src,dst,method=cv2.RANSAC,ransacReprojThreshold=3)
assert keep.sum()>20,(len(good),keep.sum())
aligned=cv2.warpAffine(new,M,(old.shape[1],old.shape[0]),flags=cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_CONSTANT)
# Composite imagegen's clean inner back-hair repair, including old fingertip remnants.
# Outside this lower central repair window the original image is preserved exactly.
mask=Image.new('L',(old.shape[1],old.shape[0]));ImageDraw.Draw(mask).rectangle((210,975,1040,1400),fill=255);mask=mask.filter(ImageFilter.GaussianBlur(24))
result=Image.composite(Image.fromarray(aligned),Image.fromarray(old),mask)
result.save(r/'generated/Hair_Back.png')
Image.fromarray(aligned).save(r/'aligned-back-hair.png')
print(json.dumps({'matches':len(good),'inliers':int(keep.sum()),'matrix':M.tolist()}))
