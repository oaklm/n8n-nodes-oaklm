// A small stand-in for https://api.oaklm.com. It costs nothing and needs no network.
// Say `call <tool> <JSON>` and it calls that tool. Any other question gets a fixed answer.
import { createServer } from 'node:http'

export const goodKey = 'test-key'

const listed = (id, name, context, reply, prices, settings) => ({
  id,
  object: 'model',
  created: 1797811200,
  owned_by: 'oaklm',
  name,
  context_length: context,
  max_output_tokens: reply,
  architecture: { input_modalities: ['text'], output_modalities: ['text'] },
  pricing: { prompt: prices[0], completion: prices[2], input_cache_read: prices[1] },
  top_provider: { context_length: context, max_completion_tokens: reply },
  supported_parameters: ['max_tokens', 'stop', 'tools', 'tool_choice', ...settings],
})
const thinks = ['temperature', 'top_p', 'reasoning', 'reasoning_effort']
export const models = [
  listed('deepseek-v4.1-flash-1214', 'DeepSeek V4.1 Flash 1214', 1_000_000, 16_384, ['0.000000018', '0.0000000015', '0.00000009'], thinks),
  listed('glm-5.4', 'GLM 5.4', 1_000_000, 8_192, ['0.00000066', '0.000000121', '0.00000218'], thinks),
  listed('test-small', 'Test Small', 262_144, 4_096, ['0.0000001', '0.0000001', '0.0000002'], []),
]

const refuse = (response, status, code, message) => {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify({ error: { message, code, type: 'oaklm_error' } }))
}
const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('')

// What the model writes: `thought`, `text` and at most one tool call.
const reply = (body) => {
  const last = body.messages.at(-1)
  if (last.role === 'tool') return { text: `The tool said: ${textOf(last.content).trim()}` }
  const [, name, input] = /call (\S+) (\{.*\})/.exec(textOf(last.content)) ?? []
  if (name && body.tools?.some((tool) => tool.function.name === name)) return { thought: 'I need a tool.', call: { name, arguments: input } }
  // Real models often put a code fence around JSON, and sometimes they write none at all.
  if (body.response_format) return { text: /poem/.test(textOf(last.content)) ? 'Leaves fall.' : '```json\n{"mood":"good"}\n```' }
  return { thought: 'A greeting. I greet back.', text: 'Hello from the forest.' }
}
const pieces = (text) => text.match(/\S+\s*/g) ?? []

export async function startFakeApi() {
  // `list` can be changed to act out a model that cannot answer now.
  const api = { requests: [], list: models }
  const server = createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    const body = raw ? JSON.parse(raw) : undefined
    api.requests.push({ method: request.method, path: request.url, headers: request.headers, body })
    if (request.headers.authorization !== `Bearer ${goodKey}`)
      return refuse(response, 401, 'invalid_api_key', 'Provide an active OakLM API key.')
    if (request.url === '/v1/models') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      return response.end(JSON.stringify({ object: 'list', data: api.list }))
    }
    if (request.url !== '/v1/chat/completions') return refuse(response, 404, 'not_found', 'Unknown address.')
    if (!api.list.some(({ id }) => id === body.model)) return refuse(response, 404, 'model_not_found', 'Unknown model.')

    const { thought, text, call } = reply(body)
    const finish = call ? 'tool_calls' : 'stop'
    const usage = { prompt_tokens: 1000, completion_tokens: 20, total_tokens: 1020, prompt_tokens_details: { cached_tokens: 400 } }
    const frame = { id: `chatcmpl-${api.requests.length}`, created: 1797811200, model: body.model }
    const showsThought = request.headers['x-oaklm-reasoning'] === 'text' && body.reasoning_effort && thought
    const id = `call_${api.requests.length}`
    if (!body.stream) {
      const message = { role: 'assistant', content: text ?? null }
      if (call) message.tool_calls = [{ id, type: 'function', function: call }]
      response.writeHead(200, { 'Content-Type': 'application/json' })
      return response.end(
        JSON.stringify({ ...frame, object: 'chat.completion', choices: [{ index: 0, message, finish_reason: finish }], usage }),
      )
    }

    response.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const send = (data) => response.write(`data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`)
    const choice = (delta, finish_reason = null) =>
      send({ ...frame, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })
    choice({ role: 'assistant', content: '' })
    if (showsThought) for (const piece of pieces(thought)) choice({ reasoning_content: piece })
    if (text) for (const piece of pieces(text)) choice({ content: piece })
    if (call) {
      choice({ tool_calls: [{ index: 0, id, type: 'function', function: { name: call.name, arguments: '' } }] })
      // The arguments arrive in two halves, as they do from a real model.
      const half = Math.ceil(call.arguments.length / 2)
      for (const part of [call.arguments.slice(0, half), call.arguments.slice(half)])
        choice({ tool_calls: [{ index: 0, function: { arguments: part } }] })
    }
    choice({}, finish)
    if (body.stream_options?.include_usage) send({ ...frame, object: 'chat.completion.chunk', choices: [], usage })
    send('[DONE]')
    response.end()
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  api.url = `http://127.0.0.1:${server.address().port}/v1`
  api.chats = () => api.requests.filter(({ path }) => path === '/v1/chat/completions').map(({ body }) => body)
  api.close = () => (server.closeAllConnections(), new Promise((resolve) => server.close(resolve)))
  return api
}
