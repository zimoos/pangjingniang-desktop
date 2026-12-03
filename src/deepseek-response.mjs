import{replyFormat}from'./reply.mjs';
export function responseRequest({model,messages,tools,repair=false}){
 const input=messages.flatMap(m=>{if(m.role==='tool')return[{type:'function_call_output',call_id:m.tool_call_id,output:m.content}];if(m.role==='assistant'&&m.tool_calls?.length)return[...(m.content?[{role:'assistant',content:m.content}]:[]),...m.tool_calls.map(c=>({type:'function_call',call_id:c.id,name:c.function.name,arguments:c.function.arguments}))];return[{role:m.role,content:m.content}];});
 return{model,input,tools:tools.map(({type,function:f})=>({type,...f})),tool_choice:repair?'none':'auto',text:{format:replyFormat},max_output_tokens:1800,reasoning:{effort:'none'}};
}
export function responseMessage(data){
 if(!Array.isArray(data?.output))throw Error('DeepSeek 未返回可用回复');const calls=data.output.filter(i=>i.type==='function_call').map(c=>({id:c.call_id,type:'function',function:{name:c.name,arguments:c.arguments}}));const content=data.output.filter(i=>i.type==='message').flatMap(i=>i.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');return{role:'assistant',content:content||null,...(calls.length?{tool_calls:calls}:{})};
}
