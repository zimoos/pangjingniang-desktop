(()=>{
const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 1280 1280');svg.setAttribute('class','action-effects');svg.setAttribute('aria-hidden','true');document.querySelector('#stage').append(svg);
const S=Math.sin,C=Math.cos;
function star(x,y,r,fill,opacity=1){let points=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,d=i%2?r*.43:r;points.push(`${x+C(a)*d},${y+S(a)*d}`)}return `<polygon points="${points.join(' ')}" fill="${fill}" stroke="#bd8f43" stroke-width="2.5" opacity="${opacity}"/>`}
window.drawWhaleEffects=(mode,t,p)=>{
 const [mx,my]=liveRig.anchor('Mouth_Closed');let content='';const fade=Math.min(1,t*5),color='#6c87ad';
 if(mode==='dizzy'){const cx=mx,cy=my-350;content+=`<ellipse cx="${cx}" cy="${cy}" rx="220" ry="49" fill="none" stroke="#9ab5d7" stroke-width="3" stroke-dasharray="7 13" opacity=".6"/>`;for(let i=0;i<5;i++){const a=t*2.1+i*Math.PI*2/5;content+=star(cx+C(a)*220,cy+S(a)*49,15+3*S(a),'#ffe09a',.75+.25*(S(a)+1)/2);}}
 if(mode==='sleep'){for(let i=0;i<3;i++){const q=(t*.3+i/3)%1,x=mx+200+q*75,y=my-100-q*220;content+=`<text x="${x}" y="${y}" font-family="Georgia,serif" font-size="${25+q*23}" font-weight="bold" fill="${color}" opacity="${S(q*Math.PI)*.85}">Z</text>`;}}
 if(mode==='scold'){const x=mx+235,y=my-145,scale=1+.12*S(t*10);content+=`<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="#db7777" stroke-width="7" stroke-linecap="round"><path d="M-23 -7H-13Q-7 -7-7 -13V-23M7 -23V-13Q7 -7 13 -7H23M23 7H13Q7 7 7 13V23M-7 23V13Q-7 7-13 7H-23"/></g>`;if(t%4>3.35)content+=`<path d="M${mx+40} ${my+10}q60-40 95 0q-20 30-60 15" fill="#ffffffd0" stroke="#cbd8e8" stroke-width="2"/>`;}
 if(mode==='eat'){const q=t%4.6;if(q>1.05&&q<2){const k=(q-1.05)/.95;for(let i=0;i<5;i++){const x=mx-16+(i-2)*13*k,y=my+18+95*k+6*S(i);content+=`<rect x="${x}" y="${y}" width="${4+i%3}" height="5" rx="1" transform="rotate(${k*110+i*30} ${x} ${y})" fill="#c39450" opacity="${1-k}"/>`;}}if(q>3.65)content+=star(mx+175,my-40,16+3*S(t*6),'#ffe4a7');}
 if(mode==='work'){const x=mx+250,y=my+60,breakTime=t%6>4.8;content+=`<g transform="translate(${x} ${y})"><rect x="-75" y="-44" width="150" height="88" rx="17" fill="#faffffed" stroke="#98b5c8" stroke-width="3"/><path d="M-47-18H22M-47-3H43M-47 12H13" stroke="#a4bad1" stroke-width="5" stroke-linecap="round"/>`;if(breakTime)content+='<path d="M26 14l9 9 19-22" fill="none" stroke="#6aa692" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>';else content+=`<rect x="-47" y="28" width="${15+(t%4.8)/4.8*80}" height="5" rx="2" fill="#7597bf"/>`;content+='</g>';}
 svg.style.opacity=String(fade);svg.innerHTML=content;
};
})();
