(()=>{
const modes=[
 ['talk','说话','口型 · 眉飞色舞','我跟你说哦，这件事真的超——好笑！'],
 ['scold','叉腰碎碎念','叉腰 · 气鼓鼓','我不凶！我是在大声讲道理！'],
 ['eat','吃东西','咬饼干 · 满足咀嚼','先吃一口……唔，好吃！'],
 ['dizzy','晕头转向','摇摇晃晃 · 小星星','等一下，谁把世界的旋转开关打开了？'],
 ['sleep','睡觉','闭眼 · 慢慢点头','呼……小饼干记得给我留一块……'],
 ['work','工作中','交替敲键盘 · 偷偷认真','哒哒哒……这次真的没有在摸鱼！'],
 ['idle','陪伴','呼吸 · 偷偷看你','我在呢，今天也陪着你。'],
 ['happy','开心','笑眼 · 得意摇摇','嘿嘿，开心得冒泡了！'],
 ['shy','害羞','脸红 · 躲开视线','别、别一直盯着我看呀。'],
 ['surprise','惊讶','睁眼 · 小小后仰','诶？！还有这种好事？'],
 ['angry','小脾气','皱眉 · 哼一声','哼！……一块小饼干就哄好了。'],
 ['sad','委屈','垂眼 · 歪歪头','我的小饼干，怎么只剩碎屑了。'],
 ['wave','打招呼','招手 · 眨眨眼','喂——这里有一只小鲸在等你！'],
 ['explain','摊手','无辜 · 摇摇头','我只是路过，饼干真的不是我吃的。'],
 ['point','有主意了','指向 · 小得意','叮！我有一个绝妙的小主意。']
];
const $=s=>document.querySelector(s),clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),S=Math.sin,C=Math.cos;
let mode='idle',prevTime=0,time=0,entered=0,auto=true,paused=false,follow=false,mouse=[0,0],state={},springs={},poseCurrent=0,pendingPose=0;
const poseMap={wave:1,explain:2,point:3,talk:2,scold:4,eat:5,work:6};
for(const [id,title,sub] of modes){const b=document.createElement('button');b.className='mood';b.dataset.mode=id;b.innerHTML=`<b>${title}</b><small>${sub}</small>`;b.onclick=()=>select(id,true);$('#moods').append(b)}
function select(id,manual=false){if(!modes.some(m=>m[0]===id))return;mode=id;entered=time;if(manual){auto=false;$('#auto').textContent='开始自动演示';$('#auto').classList.remove('on')}const m=modes.find(m=>m[0]===id);$('#mood-label').textContent=m[1];$('#quote').textContent=m[3];document.querySelectorAll('.mood').forEach(b=>b.classList.toggle('active',b.dataset.mode===id));pendingPose=poseMap[id]||0;}
$('#auto').onclick=()=>{auto=!auto;entered=time;$('#auto').textContent=auto?'暂停自动演示':'开始自动演示';$('#auto').classList.toggle('on',auto)};
$('#pause').onclick=()=>{paused=!paused;$('#pause').textContent=paused?'继续动作':'暂停动作'};
$('#follow').onclick=()=>{follow=!follow;$('#follow').classList.toggle('on',follow)};
$('#stage').onpointermove=e=>{const r=e.currentTarget.getBoundingClientRect();mouse=[clamp((e.clientX-r.left)/r.width*2-1,-1,1),clamp(1-(e.clientY-r.top)/r.height*2,-1,1)]};$('#stage').onpointerleave=()=>mouse=[0,0];
function targets(t){const a=t-entered;let p={ParamAngleX:5*S(t*.6),ParamAngleY:2*S(t*.8),ParamAngleZ:3*S(t*.65),ParamBodyAngleX:1.2*S(t*.6),ParamBodyAngleY:.5*S(t*.8),ParamBodyAngleZ:.8*S(t*.65),ParamBreath:.5+.5*S(t*1.7),ParamEyeLOpen:1,ParamEyeROpen:1,ParamEyeBallX:.12*S(t*.7),ParamEyeBallY:.08*S(t*.6),ParamMouthOpenY:0,ParamMouthForm:0,ParamMouthVariant:0,ParamEyeSmile:0,ParamBrowForm:0,ParamCheek:0,ParamWorkTap:0,ParamNibble:0};
 const blink=t%4.2,open=blink<.23?1-Math.sin(Math.PI*blink/.23):1;p.ParamEyeLOpen=p.ParamEyeROpen=open;
 if(mode==='happy'){p.ParamEyeSmile=1;p.ParamEyeLOpen=p.ParamEyeROpen=0;p.ParamAngleZ=9*S(a*3);p.ParamBodyAngleZ=2.8*S(a*3-.3);p.ParamAngleY=7;p.ParamMouthOpenY=.3+.12*S(a*4);p.ParamMouthForm=1;}
 if(mode==='shy'){p.ParamAngleY=-8;p.ParamAngleZ=-7+2*S(a*1.2);p.ParamEyeBallX=-.45;p.ParamEyeBallY=-.2;p.ParamCheek=.85;p.ParamEyeLOpen*=.85;p.ParamEyeROpen*=.85;}
 if(mode==='surprise'){p.ParamMouthVariant=1;p.ParamMouthOpenY=.7;p.ParamAngleY=9;p.ParamEyeLOpen=p.ParamEyeROpen=1.1;p.ParamAngleX=5*S(a*1.5);p.ParamAngleZ=3*S(a*2);}
 if(mode==='angry'){p.ParamBrowForm=-1;p.ParamMouthVariant=-2;p.ParamAngleX=12*Math.exp(-a*.6)*S(a*7);p.ParamAngleZ=-5;p.ParamAngleY=5;p.ParamEyeLOpen*=.8;p.ParamEyeROpen*=.8;}
 if(mode==='sad'){p.ParamBrowForm=1;p.ParamMouthVariant=-2;p.ParamAngleY=-8;p.ParamAngleZ=7;p.ParamEyeLOpen*=.7;p.ParamEyeROpen*=.7;p.ParamEyeBallY=-.25;}
 if(mode==='talk'){const pause=a%5>4.25;p.ParamMouthOpenY=pause?0:.12+.66*Math.abs(S(a*9))*(.7+.3*S(a*2));p.ParamMouthVariant=!pause&&a%2.6<.35?1:0;p.ParamAngleY=4*S(a*3.2);p.ParamAngleX=9*S(a*.95);p.ParamAngleZ=4*S(a*1.8);p.ParamBodyAngleZ=1.5*S(a*1.8-.3);p.ParamMouthForm=.65;p.ParamBrowForm=.25*S(a*2);}
 if(mode==='scold'){const huff=a%4>3.35;p.ParamBrowForm=-1;p.ParamEyeLOpen*=.82;p.ParamEyeROpen*=.82;p.ParamAngleX=9*S(a*4.2);p.ParamAngleY=5+3*S(a*2.8);p.ParamAngleZ=7*S(a*2.3);p.ParamBodyAngleZ=3*S(a*2.3-.2);p.ParamMouthOpenY=huff?0:.18+.65*Math.abs(S(a*10));p.ParamMouthVariant=huff?-2:0;p.ParamCheek=.3;}
 if(mode==='eat'){const c=a%4.6;let hand=c<.65?-1+c/.65:c<1.1?0:c<1.8?-(c-1.1)/.7:-1;p.ParamNibble=hand;p.ParamAngleX=2;p.ParamAngleY=c<1.1?-3:1+1.3*S(a*8);p.ParamAngleZ=2*S(a*1.4);p.ParamBodyAngleZ=.5*S(a*2);p.ParamEyeBallY=-.2;p.ParamMouthOpenY=c<1.1?.45:c<3.9?.1+.23*Math.abs(S(a*11)):0;p.ParamMouthForm=.8;p.ParamCheek=.22;if(c>3.65){p.ParamEyeSmile=1;p.ParamEyeLOpen=p.ParamEyeROpen=0;}}
 if(mode==='dizzy'){p.ParamAngleX=13*S(a*2.2);p.ParamAngleY=7*C(a*2.2);p.ParamAngleZ=21*S(a*1.9);p.ParamBodyAngleZ=7*S(a*1.9-.55);p.ParamEyeBallX=.8*C(a*3.7);p.ParamEyeBallY=.5*S(a*3.7);p.ParamEyeLOpen=p.ParamEyeROpen=.8;p.ParamBrowForm=.65;p.ParamMouthVariant=1;p.ParamMouthOpenY=.3+.08*S(a*3);}
 if(mode==='sleep'){p.ParamEyeLOpen=p.ParamEyeROpen=0;p.ParamAngleX=0;p.ParamAngleY=-12-3*S(a*.85);p.ParamAngleZ=13+2*S(a*.65);p.ParamBodyAngleZ=1.5+S(a*.65)*.5;p.ParamBreath=.5+.5*S(a*1.1);p.ParamMouthOpenY=.03+.025*(.5+.5*S(a*1.1));p.ParamEyeBallX=p.ParamEyeBallY=0;}
 if(mode==='work'){const typing=a%6<4.8;p.ParamWorkTap=typing?S(a*14):0;p.ParamAngleY=typing?-7+1.2*S(a*7):3;p.ParamAngleX=typing?2*S(a*1.1):7;p.ParamAngleZ=1.4*S(a*1.3);p.ParamEyeBallY=typing?-.35:.1;p.ParamEyeBallX=.18*S(a*2);p.ParamBodyAngleZ=.45*S(a*2);p.ParamMouthForm=.4;}
 if(mode==='wave'){p.ParamAngleZ=7*S(a*2.5);p.ParamBodyAngleZ=2*S(a*2.5-.3);p.ParamMouthOpenY=.22;p.ParamMouthForm=.8;if(a%3<.3)p.ParamEyeROpen=0;}
 if(mode==='explain'){p.ParamAngleX=9*S(a*1.7);p.ParamBrowForm=.5;p.ParamMouthOpenY=.12+.3*Math.abs(S(a*5));}
 if(mode==='point'){p.ParamAngleZ=-7;p.ParamAngleY=5;p.ParamEyeBallY=.25;p.ParamMouthForm=1;p.ParamMouthOpenY=.3;if(a%3<.28)p.ParamEyeLOpen=0;}
 if(follow&&!['sleep','dizzy','eat','work'].includes(mode)){p.ParamEyeBallX=mouse[0]*.6;p.ParamEyeBallY=mouse[1]*.4;p.ParamAngleX+=mouse[0]*6;p.ParamAngleY+=mouse[1]*4;}return p;}
function tick(dt){time+=dt;if(auto&&time-entered>7)select(modes[(modes.findIndex(m=>m[0]===mode)+1)%modes.length][0]);
 for(const[k,v]of Object.entries(targets(time))){const speed=k==='ParamCheek'?2.5:k==='ParamWorkTap'?50:k.includes('Eye')||k==='ParamMouthOpenY'?25:8;state[k]=(state[k]??v)+(v-(state[k]??v))*(1-Math.exp(-speed*dt));}
 const hairGoal=state.ParamAngleX/30*.45+state.ParamAngleZ/30*.45;
 for(const [k,stiff,damp] of [['ParamHairBang',100,17],['ParamHairSideL',60,12],['ParamHairSideR',65,12],['ParamHairBack',45,10],['ParamHairBun',80,13]]){let s=springs[k]??{x:0,v:0};s.v+=(stiff*(hairGoal-s.x)-damp*s.v)*dt;s.x+=s.v*dt;springs[k]=s;state[k]=clamp(s.x,-.7,.7);if(k!=='ParamHairBang'&&k!=='ParamHairBun'){let tip=springs[k+'2']??{x:0,v:0};tip.v+=(35*(s.x-tip.x)-8*tip.v)*dt;tip.x+=tip.v*dt;springs[k+'2']=tip;state[k+'2']=clamp(tip.x,-.75,.75);}}
 state.ParamHairPitch=state.ParamAngleY/30*.3;
 // One discrete selector prevents overlapping arms and avoids multiplying independent pose switches.
 if(time-entered>.12)poseCurrent=pendingPose;state.ParamArmPose=poseCurrent;
 const performed=window.performWhale(state,time);liveRig.render(performed);window.drawWhaleEffects?.(mode,time-entered,performed);
}
function frame(ts){const dt=Math.min((ts-prevTime)/1000||0,1/30);prevTime=ts;if(!paused)tick(dt);requestAnimationFrame(frame)}
window.demo={select,step:tick,get state(){return state},get mode(){return mode},pause(v){paused=v;auto=false},modes};
bootLiveRig($('#character'),window.MODEL_DATA).then(()=>{$('#loading').classList.add('hidden');select('idle');requestAnimationFrame(frame)}).catch(e=>{$('#loading').textContent='模型加载失败：'+e.message;console.error(e)});
})();
