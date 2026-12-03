import {express,resolveEyeLayers} from './expressions.mjs';
const modes=new Set(['idle','talk','scold','eat','dizzy','sleep','work','wave','explain','point','shy','happy','surprise','angry','sad']);
const emotions=new Set(['neutral','happy','amused','shy','sad','surprised','playful_annoyance']);
let pending={mode:'idle',emotion:'neutral',intensity:.5,speaking:false},mouth=0,lastMouth=0,smooth={};
const canvas=document.querySelector('#character');
function apply(){if(!window.demo)return;const mode=modes.has(pending.mode)?pending.mode:'idle';demo.select(mode,true);canvas.dataset.mode=mode;canvas.dataset.emotion=pending.emotion;canvas.dataset.speaking=String(pending.speaking);}
window.addEventListener('message',e=>{
 if(e.source!==parent||e.origin!==location.origin)return;
 if(e.data?.type==='whale.performance'){
  const s=e.data.state||{};pending={mode:modes.has(s.mode)?s.mode:'idle',emotion:emotions.has(s.emotion)?s.emotion:'neutral',intensity:Number.isFinite(s.intensity)?s.intensity:.5,speaking:s.speaking===true};
  if(!pending.speaking){mouth=0;lastMouth=0;}apply();
 }else if(e.data?.type==='whale.mouth'&&Number.isFinite(e.data.value)){mouth=Math.max(0,Math.min(1,e.data.value));lastMouth=performance.now();}
});
window.performWhale=(base,time)=>{
 const target=express(base,{...pending,mouth:performance.now()-lastMouth<200?mouth:0});
 // Keep facial transitions soft, but stop the mouth immediately when interrupted.
 for(const [k,v] of Object.entries(target)){const facial=/Eye|Brow|Cheek|Mouth/.test(k);smooth[k]=facial?(smooth[k]??v)+(v-(smooth[k]??v))*.32:v;}
 if(!pending.speaking&&!['eat','sleep'].includes(pending.mode))smooth.ParamMouthOpenY=0;
 canvas.dataset.mouth=String(Math.round((smooth.ParamMouthOpenY||0)*100)/100);
 return resolveEyeLayers(smooth);
};
const script=document.createElement('script');script.src='motion.js';document.body.append(script);
function ready(){if(window.rigReady&&window.demo){apply();canvas.dataset.ready='true';parent.postMessage({type:'whale.ready'},location.origin);}else requestAnimationFrame(ready);}ready();
