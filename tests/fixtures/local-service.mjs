import { createServer } from 'node:http';

// A deterministic peer for checking Pi and the desktop transport offline.
export function localServiceFixture({provider, file, model = 'local-tools'}) {
  const requests = [];
  const server = createServer(async (req, res) => {
    requests.push(req.method + ' ' + req.url);
    res.setHeader('content-type', 'application/json');
    if (provider === 'ollama') {
      if (req.url === '/api/tags') return res.end(JSON.stringify({models:[{name:model}]}));
      if (req.url === '/api/show') return res.end(JSON.stringify({capabilities:['completion','tools']}));
      if (req.url === '/api/ps') return res.end(JSON.stringify({models:[{name:model,context_length:16384}]}));
    } else if (req.url === '/api/v1/models') {
      return res.end(JSON.stringify({models:[{type:'llm',key:model,loaded_instances:[{id:model,config:{context_length:16384}}]}]}));
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      res.writeHead(404); res.end(); return;
    }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const probe = body.tools.length === 1 && body.tools[0].function.name === 'check_connection';
    const last = body.messages.at(-1);
    const call = probe || last.role !== 'tool';
    const delta = call ? {tool_calls:[{index:0, type:'function', id:'call_test',
      function:{name:probe ? 'check_connection' : 'read', arguments:JSON.stringify(probe ? {} : {path:file})}}]}
      : {content:typeof last.content === 'string' ? last.content : last.content.map(part => part.text || '').join('')};
    res.writeHead(200, {'content-type':'text/event-stream'});
    for (const [part,finish_reason] of [[{role:'assistant',...delta},null],[{},call ? 'tool_calls' : 'stop']]) {
      res.write('data: ' + JSON.stringify({id:'local-call',model,object:'chat.completion.chunk',
        choices:[{index:0,delta:part,finish_reason}]}) + '\n\n');
    }
    res.end('data: [DONE]\n\n');
  });
  return {server, requests};
}
