const clamp=x=>Math.max(0,Math.min(1,x));
export function express(base,{emotion='neutral',intensity=.5,speaking=false,mouth=0,mode='idle'}={}){
 const p={...base},k=.45+.55*clamp(Number.isFinite(intensity)?intensity:.5);
 if(emotion==='happy'){p.ParamEyeSmile=1;p.ParamEyeLOpen=p.ParamEyeROpen=0;p.ParamMouthForm=k;p.ParamCheek=.2*k;}
 if(emotion==='amused'){p.ParamEyeSmile=0;p.ParamEyeLOpen=.85;p.ParamEyeROpen=0;p.ParamEyeBallX=.3*k;p.ParamAngleZ=-6*k;p.ParamMouthForm=k;p.ParamCheek=.25*k;}
 if(emotion==='shy'){p.ParamCheek=k;p.ParamAngleY=-8*k;p.ParamAngleZ=-7*k;p.ParamEyeBallX=-.45*k;p.ParamEyeBallY=-.2*k;p.ParamEyeLOpen*=.85;p.ParamEyeROpen*=.85;}
 if(emotion==='sad'){p.ParamBrowForm=k;p.ParamMouthVariant=-2;p.ParamAngleY=-8*k;p.ParamAngleZ=7*k;p.ParamEyeLOpen*=.7;p.ParamEyeROpen*=.7;p.ParamEyeBallY=-.25*k;}
 if(emotion==='playful_annoyance'){p.ParamBrowForm=-k;p.ParamCheek=.3*k;p.ParamAngleY=5*k;p.ParamEyeLOpen*=.8;p.ParamEyeROpen*=.8;}
 if(emotion==='surprised'){p.ParamEyeLOpen=p.ParamEyeROpen=1+.1*k;p.ParamAngleY=9*k;p.ParamMouthVariant=1;}
 if(speaking){p.ParamMouthOpenY=clamp(mouth);p.ParamMouthVariant=emotion==='surprised'?1:['sad','playful_annoyance'].includes(emotion)?-2:0;}
 if(mode==='sleep'){p.ParamEyeSmile=0;p.ParamEyeLOpen=p.ParamEyeROpen=0;}
 return p;
}
// The artwork swaps open-eye and smiling-eye textures. Fractional opacity washes out the iris.
export function resolveEyeLayers(params){
 const p={...params};p.ParamEyeSmile=(p.ParamEyeSmile||0)>=.5?1:0;
 if(p.ParamEyeSmile===1)p.ParamEyeLOpen=p.ParamEyeROpen=0;
 return p;
}
