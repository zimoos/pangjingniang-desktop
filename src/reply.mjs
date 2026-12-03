export const replyFormat={type:'json_schema',name:'whale_reply',schema:{type:'object',properties:{text:{type:'string'},tone:{type:'string',pattern:'的说$'}},required:['text','tone'],additionalProperties:false}};
export function parseReply(content){
 let value;try{value=JSON.parse(content);}catch{throw Error('回复必须包含 JSON 格式的 text 和 tone');}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['text','tone'].includes(k))||typeof value.text!=='string'||!value.text.trim()||typeof value.tone!=='string'||!value.tone.trim())throw Error('回复必须包含有效的文字和语气');
 const text=value.text.trim(),tone=value.tone.trim();if(text.length>12000||tone.length>120||!tone.endsWith('的说'))throw Error('语气必须使用“……的说”的格式');return{text,tone};
}
