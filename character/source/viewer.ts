import { CubismFramework } from './sdk-web/CubismSdkForWeb-5-r.5/Framework/src/live2dcubismframework';
import { CubismMoc } from './sdk-web/CubismSdkForWeb-5-r.5/Framework/src/model/cubismmoc';
import { CubismMatrix44 } from './sdk-web/CubismSdkForWeb-5-r.5/Framework/src/math/cubismmatrix44';
import { CubismRenderer_WebGL } from './sdk-web/CubismSdkForWeb-5-r.5/Framework/src/rendering/cubismrenderer_webgl';
const W:any=window;
export async function boot(canvas:HTMLCanvasElement, data:any) {
 const nativeFetch=window.fetch.bind(window);
 window.fetch=async(input:any,init:any)=>{const url=typeof input==='string'?input:input.url;const name=url.split('/').pop();if(data.shaders[name])return new Response(data.shaders[name]);return nativeFetch(input,init);};
 CubismFramework.startUp();CubismFramework.initialize();
 const bytes=data.mocURL ? new Uint8Array(await (await nativeFetch(data.mocURL)).arrayBuffer()) : Uint8Array.from(atob(data.moc),c=>c.charCodeAt(0));
 const moc=CubismMoc.create(bytes.buffer,true),model=moc.createModel();
 const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:true,preserveDrawingBuffer:true});
 if(!gl)throw Error('浏览器未启用 WebGL');
 const renderer=new CubismRenderer_WebGL();renderer.initialize(model);renderer.startUp(gl);renderer.setIsPremultipliedAlpha(true);
 for(let i=0;i<data.textures.length;i++){const im=new Image();im.src=data.textures[i];await im.decode();const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);renderer.bindTexture(i,t);}
 const id=(s:string)=>CubismFramework.getIdManager().getId(s);
 for(const group of data.pose?.Groups||[]){group.forEach((part:any,i:number)=>{model.setPartOpacityById(id(part.Id),i===0?1:0);for(const link of part.Link||[])model.setPartOpacityById(id(link),i===0?1:0);});}
 const defaultValues:any={};for(let i=0;i<model.getParameterCount();i++)defaultValues[String(model.getParameterId(i).getString())]=model.getParameterDefaultValue(i);
 const aliases:any={ParamPoseWave:1,ParamPoseExplain:2,ParamPosePoint:3};
 function anchor(name:string){const i=model.getDrawableIndex(id(name));if(i<0)return [640,700];const v=model.getDrawableVertices(i);let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let j=0;j<v.length;j+=2){x0=Math.min(x0,v[j]);x1=Math.max(x1,v[j]);y0=Math.min(y0,v[j+1]);y1=Math.max(y1,v[j+1]);}const scale=.9*1280/Math.max(model.getCanvasWidth(),model.getCanvasHeight());return [640+(x0+x1)*.5*scale,640-(y0+y1)*.5*scale];}
 function render(values:any={}){values={...values};if(values.ParamArmPose===undefined){for(const[k,n]of Object.entries(aliases))if((values[k]??0)>=.5)values.ParamArmPose=n;}for(const [k,v] of Object.entries(defaultValues))model.setParameterValueById(id(k),v as number);for(const [k,v] of Object.entries(values))model.setParameterValueById(id(k),v as number);model.update();gl.viewport(0,0,canvas.width,canvas.height);gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);const m=new CubismMatrix44();const scale=.90*2/Math.max(model.getCanvasWidth(),model.getCanvasHeight());m.scale(scale,scale);renderer.setMvpMatrix(m);renderer.setRenderState(null,[0,0,canvas.width,canvas.height]);renderer.drawModel('local-shaders/');}
 W.liveRig={render,anchor,model,moc,renderer,defaultValues};render();W.rigReady=true;return W.liveRig;
}
W.bootLiveRig=boot;
