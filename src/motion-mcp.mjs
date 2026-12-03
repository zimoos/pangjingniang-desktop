import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const motions = {
  idle: '待机',
  talk: '说话',
  scold: '叉腰碎碎念',
  eat: '吃东西',
  dizzy: '晕头转向',
  sleep: '睡觉',
  work: '敲键盘',
  wave: '挥手',
  explain: '摊手',
  point: '指向',
  shy: '害羞',
  happy: '开心',
  surprise: '惊讶',
  angry: '生气',
  sad: '委屈',
};

export async function createMotionMcp(play) {
  const server = new McpServer({ name: 'whale-motion', version: '1.0.0' });
  for (const [motion, description] of Object.entries(motions)) {
    server.registerTool(`motion_${motion}`, { description, inputSchema: {} }, async () => {
      await play(motion);
      return { content: [{ type: 'text', text: motion }], structuredContent: { motion } };
    });
  }

  const client = new Client({ name: 'whale-desktop', version: '1.0.0' });
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  async function close() {
    await Promise.all([client.close(), server.close()]);
  }

  try {
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const { tools } = await client.listTools();
    const names = new Set(tools.map(tool => tool.name));
    const definitions = tools.map(({ name, description, inputSchema }) => ({
      type: 'function',
      function: { name, description, parameters: inputSchema },
    }));
    return {
      definitions,
      has: name => names.has(name),
      async call(name, args) {
        if (args === null || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) {
          throw Error('动作工具不接受参数');
        }
        const result = await client.callTool({ name, arguments: args });
        if (result.isError) throw Error(result.content?.[0]?.text || '动作执行失败');
        return result.structuredContent;
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
