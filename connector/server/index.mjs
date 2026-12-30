// A small MCP server over stdio, with no dependencies.
import readline from 'node:readline';
import * as gpt from './chatgpt.mjs';

const obj = (properties = {}, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const read = { readOnlyHint: true, openWorldHint: true };
const TOOLS = [
  { name: 'chatgpt_status', description: 'Says whether a ChatGPT account is signed in on this computer, and which models it can use.', inputSchema: obj(), annotations: read, run: gpt.status },
  { name: 'chatgpt_sign_in', description: 'Opens the browser so the user can sign in to their own ChatGPT account. Use only when the user asks to connect ChatGPT.', inputSchema: obj(), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true }, run: gpt.signIn },
  { name: 'chatgpt_sign_out', description: 'Signs out of ChatGPT and deletes the saved login from this computer.', inputSchema: obj(), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true }, run: gpt.signOut },
  { name: 'chatgpt_ask', description: 'Sends one prompt to ChatGPT using the user’s own plan. Returns a job id. Read the answer with chatgpt_result.', inputSchema: obj({ prompt: { type: 'string' }, model: { type: 'string' }, images: { type: 'array', items: { type: 'string' }, description: 'Pictures as data: URLs' } }, ['prompt']), annotations: read, run: gpt.ask },
  { name: 'chatgpt_result', description: 'Waits a few seconds for a job and returns its answer when done. Set stop to cancel it.', inputSchema: obj({ job: { type: 'string' }, stop: { type: 'boolean' } }, ['job']), annotations: read, run: gpt.result },
];
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');

async function handle({ id, method, params }) {
  if (id === undefined) return;
  if (method === 'initialize') return out({ id, result: { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'practice-test-connector', version: '1.1.0' } } });
  if (method === 'ping') return out({ id, result: {} });
  if (method === 'tools/list') return out({ id, result: { tools: TOOLS.map(({ run, ...t }) => t) } });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params?.name);
    if (!tool) return out({ id, error: { code: -32602, message: 'Unknown tool' } });
    try { out({ id, result: { content: [{ type: 'text', text: JSON.stringify(await tool.run(params.arguments || {})) }] } }); }
    catch (e) { out({ id, result: { isError: true, content: [{ type: 'text', text: e.code ? e.message : 'Something went wrong on this computer. Try again.' }] } }); }
    return;
  }
  out({ id, error: { code: -32601, message: 'Method not found' } });
}
readline.createInterface({ input: process.stdin }).on('line', (l) => { let m; try { m = JSON.parse(l); } catch { return; } handle(m); }).on('close', () => process.exit(0));
