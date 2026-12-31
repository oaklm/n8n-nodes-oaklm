// Runs the built nodes against a fake API. `context` stands in for what n8n passes to a node.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, describe, test } from 'node:test'
import { goodKey, models, startFakeApi } from './fake-api.mjs'

const require = createRequire(import.meta.url)
const { OakLm } = require('../dist/nodes/OakLm/OakLm.node.js')
const { LmChatOakLm } = require('../dist/nodes/LmChatOakLm/LmChatOakLm.node.js')
const { OakLmApi } = require('../dist/credentials/OakLmApi.credentials.js')
const { n8n, name: packageName } = require('../package.json')

let api
before(async () => (api = await startFakeApi()))
after(() => api.close())

const context = (parameters, { key = goodKey, url = api.url, goOn = false, items = [{ json: {} }] } = {}) => ({
  getCredentials: async () => ({ apiKey: key, url }),
  getInputData: () => items,
  getNode: () => ({ name: 'OakLM', type: `${packageName}.oakLm`, typeVersion: 1, parameters: {} }),
  getNodeParameter: (name, item) => [parameters[name]].flat()[item] ?? [parameters[name]].flat()[0],
  continueOnFail: () => goOn,
  getNextRunIndex: () => 0,
  addInputData: () => ({ index: 0 }),
  addOutputData: () => {},
  setMetadata: () => {},
  logAiEvent: () => {},
  helpers: {
    getSecureEgressFilter: () => 'disabled',
    assertBinaryData: (item, field) => {
      if (!items[item].binary?.[field]) throw new Error(`This operation expects the node's input data to contain a binary file '${field}'`)
      return items[item].binary[field]
    },
    getBinaryDataBuffer: async (item, field) => items[item].binary[field].bytes,
    async httpRequestWithAuthentication(type, { method = 'GET', url, body }) {
      assert.equal(type, 'oakLmApi')
      const headers = { Authorization: `Bearer ${key}` }
      const answer = await fetch(url, { method, headers, body: body && JSON.stringify(body) })
      const data = await answer.json()
      if (!answer.ok) throw Object.assign(new Error(data.error.message), { httpCode: String(answer.status) })
      return data
    },
  },
})
const model = 'deepseek-v4.1-flash-1214'
const ask = async (parameters, settings) =>
  (await new OakLm().execute.call(context({ model, options: {}, ...parameters }, settings)))[0]
const chatModel = async (options = {}, settings) =>
  (await new LmChatOakLm().supplyData.call(context({ model, options }, settings), 0)).response

describe('package', () => {
  test('names files that exist, and its help pages belong to the right nodes', () => {
    for (const path of [...n8n.nodes, ...n8n.credentials]) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path)
    for (const [path, node] of n8n.nodes.map((path, index) => [path, [new LmChatOakLm(), new OakLm()][index]])) {
      const help = JSON.parse(readFileSync(new URL(`../${path}on`, import.meta.url), 'utf8'))
      assert.equal(help.node, `${packageName}.${node.description.name}`)
    }
  })

  test('keeps the key in a password field and uses our address', () => {
    const [key, url] = new OakLmApi().properties
    assert.equal(key.typeOptions.password, true)
    assert.equal(url.default, 'https://api.oaklm.com/v1')
  })
})

describe('models', () => {
  const search = (filter) => new OakLm().methods.listSearch.searchModels.call(context({}), filter)

  test('come from the API', async () => {
    const { results } = await search()
    assert.deepEqual(results, models.map(({ id, name }) => ({ name, value: id })))
  })

  test('can be searched by name', async () => {
    assert.deepEqual((await search('GLM')).results.map(({ value }) => value), ['glm-5.4'])
  })
})

describe('question', () => {
  test('returns the answer and sends only what was set', async () => {
    const [{ json, pairedItem }] = await ask({ question: 'Hi' })
    assert.equal(json.answer, 'Hello from the forest.')
    assert.equal(json.finishReason, 'stop')
    assert.equal(json.usage.total_tokens, 1020)
    assert.deepEqual(pairedItem, { item: 0 })
    assert.deepEqual(api.chats().at(-1), { model, messages: [{ role: 'user', content: 'Hi' }] })
  })

  test('sends every option', async () => {
    const options = { system: 'Be brief', temperature: 0, maxTokens: 50, reasoningEffort: 'low' }
    await ask({ question: 'Hi', options })
    assert.deepEqual(api.chats().at(-1), {
      model,
      messages: [
        { role: 'system', content: 'Be brief' },
        { role: 'user', content: 'Hi' },
      ],
      max_tokens: 50,
      reasoning_effort: 'low',
      temperature: 0,
    })
  })

  test('sends the pictures of its own item', async () => {
    const file = (mimeType, bytes) => ({ mimeType, bytes: Buffer.from(bytes), fileName: 'receipt' })
    const items = [
      { json: {}, binary: { front: file('image/png', 'one'), back: file('image/jpeg', 'two') } },
      { json: {}, binary: { front: file('image/webp', 'three'), back: file('image/gif', 'four') } },
    ]
    await ask({ question: ['First', 'Second'], options: { pictures: 'front, back' } }, { items })
    const picture = (url) => ({ type: 'image_url', image_url: { url } })
    assert.deepEqual(api.chats().slice(-2).map(({ messages }) => messages), [
      [{ role: 'user', content: [{ type: 'text', text: 'First' }, picture('data:image/png;base64,b25l'), picture('data:image/jpeg;base64,dHdv')] }],
      [{ role: 'user', content: [{ type: 'text', text: 'Second' }, picture('data:image/webp;base64,dGhyZWU='), picture('data:image/gif;base64,Zm91cg==')] }],
    ])
  })

  test('refuses a file that no model could read, before it costs anything', async () => {
    const before = api.requests.length
    const about = (mimeType, size = 1) => ask({ question: 'Total?', options: { pictures: 'data' } }, { items: [{ json: {}, binary: { data: { mimeType, bytes: Buffer.alloc(size), fileName: 'bill' } } }] })
    await assert.rejects(about('application/pdf'), { name: 'NodeOperationError', message: 'bill is not a PNG, JPEG, WebP or GIF picture', description: /Extract From File/ })
    await assert.rejects(about('image/heic'), { message: 'bill is not a PNG, JPEG, WebP or GIF picture', description: 'The file is of the type image/heic.' })
    await assert.rejects(about('image/png', 5_000_001), { message: 'bill is larger than 5 MB', description: /Edit Image/ })
    await assert.rejects(ask({ question: 'Total?', options: { pictures: 'data' } }), /binary file 'data'/)
    assert.equal(api.requests.length, before)
  })

  test('in JSON mode returns fields', async () => {
    const [{ json }] = await ask({ question: 'My mood as JSON', options: { json: true } })
    assert.deepEqual(json.answer, { mood: 'good' })
    assert.deepEqual(api.chats().at(-1).response_format, { type: 'json_object' })
  })

  test('without valid JSON says so and can go on with the next item', async () => {
    const parameters = { question: ['A poem', 'My mood as JSON'], options: { json: true } }
    await assert.rejects(ask(parameters), { name: 'NodeOperationError', message: 'The answer is not valid JSON' })
    const output = await ask(parameters, { goOn: true, items: [{ json: {} }, { json: {} }] })
    assert.deepEqual(output.map(({ json }) => json.error ?? json.answer), ['The answer is not valid JSON', { mood: 'good' }])
  })

  test('with a wrong key or without a network fails clearly', async () => {
    await assert.rejects(ask({ question: 'Hi' }, { key: 'wrong' }), { name: 'NodeApiError', httpCode: '401' })
    await assert.rejects(ask({ question: 'Hi' }, { url: 'http://127.0.0.1:1/v1' }), { name: 'NodeApiError' })
  })
})

describe('chat model', () => {
  test('streams an answer', async () => {
    const parts = []
    for await (const part of await (await chatModel()).stream('Hi')) if (part.content) parts.push(part.content)
    assert.deepEqual(parts, ['Hello ', 'from ', 'the ', 'forest.'])
    assert.equal(api.chats().at(-1).stream, true)
  })

  test('uses a tool and reads its result in the second turn', async () => {
    const tool = { type: 'function', function: { name: 'age_of', parameters: { type: 'object', properties: { tree: { type: 'string' } } } } }
    const withTool = (await chatModel()).bindTools([tool])
    const question = { role: 'user', content: 'call age_of {"tree":"oak"}' }
    const asked = await withTool.invoke([question])
    const [{ id, name, args }] = asked.tool_calls
    assert.deepEqual([name, args], ['age_of', { tree: 'oak' }])
    const answer = await withTool.invoke([question, asked, { role: 'tool', content: '300 years', tool_call_id: id }])
    assert.equal(answer.content, 'The tool said: 300 years')
  })

  test('sends every option', async () => {
    await (await chatModel({ json: true, maxTokens: 50, reasoningEffort: 'high', temperature: 0.2 })).invoke('Hi')
    const { max_tokens, max_completion_tokens, reasoning_effort, response_format, temperature } = api.chats().at(-1)
    assert.equal(max_tokens ?? max_completion_tokens, 50)
    assert.deepEqual([reasoning_effort, response_format, temperature], ['high', { type: 'json_object' }, 0.2])
  })

  test('says when the key is wrong, without asking again', async () => {
    const before = api.requests.length
    await assert.rejects((await chatModel({}, { key: 'wrong' })).invoke('Hi'), /Provide an active OakLM API key|Authorization failed/)
    assert.equal(api.requests.length, before + 1)
  })
})
