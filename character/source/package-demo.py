import json,base64,shutil,html
from pathlib import Path
r=Path('work/whale-live2d'); out=Path('outputs/whale-live2d'); sdk=r/'sdk-web/CubismSdkForWeb-5-r.5'
character=r/'character/whale'; runtime=character/'build/runtime'; layers=r/'art/whale/layers-st'
out.mkdir(exist_ok=True,parents=True)
jpath=next(runtime.glob('*.model3.json')); j=json.loads(jpath.read_text())['FileReferences']
data={'moc':base64.b64encode((runtime/j['Moc']).read_bytes()).decode(),'textures':['data:image/png;base64,'+base64.b64encode((runtime/p).read_bytes()).decode() for p in j['Textures']],'shaders':{p.name:p.read_text() for p in (sdk/'Framework/Shaders/WebGL').glob('*') if p.is_file()}}
scripts='<script>'+(sdk/'Core/live2dcubismcore.min.js').read_text()+'</script><script>'+(r/'viewer.js').read_text()+'</script><script>window.MODEL_DATA='+json.dumps(data)+';</script><script>'+(r/'demo-effects.js').read_text()+'</script><script>'+(r/'demo-motion.js').read_text()+'</script>'
(out/'index.html').write_text((r/'demo-shell.html').read_text().replace('<!--SCRIPTS-->',scripts))
shutil.copytree(runtime,out/'runtime',dirs_exist_ok=True);shutil.copytree(layers,out/'layers',dirs_exist_ok=True,ignore=shutil.ignore_patterns('手势和脸红.png','拆层总览.png'))
if (character/'vts').exists(): shutil.copytree(character/'vts',out/'vts',dirs_exist_ok=True)
source=out/'source';source.mkdir(exist_ok=True)
for p in ['demo-shell.html','demo-motion.js','demo-effects.js','viewer.ts','package-demo.py','build-whale.py','prepare-whale.py'] :shutil.copy2(r/p,source/p)
config=json.loads((character/'character.json').read_text());config['art']='../layers';(source/'character.json').write_text(json.dumps(config,ensure_ascii=False,indent=2))
license_out=out/'licenses';license_out.mkdir(exist_ok=True)
for p in [sdk/'Core/LICENSE.md',sdk/'Framework/LICENSE.md',sdk/'LICENSE.md']:
 if p.exists():shutil.copy2(p,license_out/(p.parent.name+'-LICENSE.md'))
layout=json.loads((layers/'layout.json').read_text())
layer_script='const layout='+json.dumps(layout)+';'
layer_script+='''
const stage=document.querySelector('#assembled'),list=document.querySelector('#list'),solo=document.querySelector('#solo'),title=document.querySelector('#title');
for(const l of layout.layers){let im=document.createElement('img');im.src='layers/'+l.texture;im.dataset.name=l.name;im.hidden=l.visible===false;stage.append(im);const row=document.createElement('label');const check=document.createElement('input');check.type='checkbox';check.checked=l.visible!==false;check.onchange=()=>im.hidden=!check.checked;const b=document.createElement('button');b.textContent=l.name;b.onclick=()=>{solo.src=im.src;title.textContent=l.name+' · '+l.group;};row.append(check,b);list.prepend(row)}
document.querySelector('#reset').onclick=()=>{location.reload()};solo.src='layers/'+layout.layers.find(l=>l.name==='Face_Skin').texture;title.textContent='Face_Skin · head';
'''
(out/'layers.html').write_text('''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小鲸 · 独立图层</title><style>*{box-sizing:border-box}body{font:14px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;background:#f5f7fa;color:#304865;margin:0;padding:28px}header{display:flex;gap:20px;align-items:center;margin-bottom:24px}a{color:#426da3}h1{font-size:22px;margin:0}main{display:grid;grid-template-columns:250px 1fr 1fr;gap:20px}#list{height:80vh;overflow:auto;background:white;border-radius:16px;padding:15px}label{display:flex;align-items:center;padding:5px;border-bottom:1px solid #eee}button{border:0;background:transparent;text-align:left;cursor:pointer;color:#425b78}button:hover{color:#2968cc}input{margin-right:8px}.box{background:repeating-conic-gradient(#f0f1f4 0% 25%,#fff 0% 50%) 0/20px 20px;border-radius:20px;position:relative;aspect-ratio:1254/1344;overflow:hidden}#assembled img{position:absolute;width:100%;height:100%;object-fit:contain;inset:0}#solo{width:100%;height:100%;object-fit:contain}h2{font-size:14px;font-weight:500}p{color:#789;font-size:12px;line-height:1.8}@media(max-width:900px){main{grid-template-columns:1fr 1fr}#list{grid-column:1/-1;height:240px}}</style><header><a href="index.html">← 动画预览</a><h1>真实透明图层</h1><button id="reset">恢复默认</button></header><p>勾选控制合成图中的可见性；点击名称单独查看该层。列表由前到后排列。手势层为替换身体的绘制姿态。</p><main><aside id="list"></aside><section><h2>按遮挡顺序合成</h2><div class="box" id="assembled"></div></section><section><h2 id="title"></h2><div class="box"><img id="solo"></div></section></main><script>'''+layer_script+'</script></html>')
print('Packaged',out,'layers',len(layout['layers']))
