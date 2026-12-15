import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import type { GenerateOptions as HarnessGenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { CredentialStore } from '../src/host/token-store.ts'
import { QianwenTokenPlanAdapter } from '../src/host/qianwen-token-plan/adapter.ts'
import { registerQianwenTokenPlanRoutes } from '../src/host/qianwen-token-plan/routes.ts'
import { QianwenCredentialStore, QianwenSettingsStore, type QianwenCredentials } from '../src/host/qianwen-token-plan/token-store.ts'
import { PROVIDER_ID } from '../src/host/qianwen-token-plan/types.ts'
import type { QianwenStatusDto } from '../src/shared/qianwen-token-plan-contracts.ts'

const dirs:string[]=[]
afterEach(async()=>{
  for(const dir of dirs.splice(0)){
    for(const name of await fs.readdir(dir).catch(()=>[] as string[])) await fs.unlink(path.join(dir,name)).catch(()=>undefined)
    await fs.rmdir(dir).catch(()=>undefined)
  }
})
class MemoryBackend implements CredentialStore<QianwenCredentials>{
  value:QianwenCredentials|null=null
  async load(){return this.value}
  async save(value:QianwenCredentials){this.value=value}
  async clear(){this.value=null}
}
async function stores(){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'qwen-adapter-'));dirs.push(dir)
  const backend=new MemoryBackend()
  const credentials=new QianwenCredentialStore('/tmp/qwen-adapter',backend)
  const settings=new QianwenSettingsStore(path.join(dir,'settings.json'))
  return {backend,credentials,settings}
}
const requestOptions=(overrides:Record<string,unknown>={})=>({
  provider:PROVIDER_ID,model:'qwen4-max',messages:[{role:'user',content:[{type:'text',text:'hello'}]}],...overrides,
}) as HarnessGenerateOptions
const SSE=[
  'data: '+JSON.stringify({choices:[{delta:{reasoning_content:'summary'},finish_reason:null}]}),
  'data: '+JSON.stringify({choices:[{delta:{encrypted_content:'cipher'},finish_reason:null}]}),
  'data: '+JSON.stringify({choices:[{delta:{content:'answer'},finish_reason:null}]}),
  'data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}],usage:{prompt_tokens:2048,completion_tokens:20,prompt_tokens_details:{cached_tokens:1024,cache_write_tokens:1024,cache_creation:{ephemeral_5m_input_tokens:0,ephemeral_1h_input_tokens:1024}},completion_tokens_details:{reasoning_tokens:10}}}),
  'data: [DONE]','',
].join('\n\n')

describe('Qwen adapter real stream path',()=>{
  it('lists the static catalog by default and resolves only the selected 1214 row in the picker', async () => {
    const { credentials, settings } = await stores()
    await credentials.write({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const fetchFn = vi.fn<typeof fetch>()
    const adapter = new QianwenTokenPlanAdapter(credentials, settings, { fetchFn })
    const id = 'deepseek-v4.1-flash-1214'
    const defaultModelList = await adapter.listModels()
    expect(defaultModelList).toHaveLength(24)
    expect(defaultModelList.map(model => model.id)).toEqual(expect.arrayContaining(['deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017', id]))

    await settings.updateSettings({ enabledModelIds: [id], defaultReasoningEffort: 'high' })
    expect(await adapter.listModels()).toMatchObject([{
      id, provider: PROVIDER_ID, name: 'DeepSeek V4.1 Flash 1214', inputModalities: ['text', 'image'],
    }])
    const resolved = await adapter.resolveModel(PROVIDER_ID, id)
    expect(resolved).toMatchObject({
      id, inputModalities: ['text', 'image'], context: { contextWindow: 1_000_000 }, defaultMaxTokens: 393_216,
      reasoning: { defaultEffort: 'high' },
    })
    expect(resolved.reasoning?.efforts.map(effort => effort.id)).toEqual(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
    await settings.updateSettings({ enabledModelIds: [] })
    expect(await adapter.listModels()).toEqual([])
    expect(fetchFn).not.toHaveBeenCalled()
  })
  it('sends the exact 1214 wire id, image and tools to the Token Plan Chat endpoint', async () => {
    const { credentials, settings } = await stores()
    await credentials.write({ apiKey: 'sk-sp-test', authenticatedAt: 1 })
    const model = 'deepseek-v4.1-flash-1214'
    await settings.updateSettings({ enabledModelIds: [model], imageDetail: 'high', maxPixels: 1_048_576 })
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(SSE, { headers: { 'content-type': 'text/event-stream' } }))
    const attachment = { attachmentId: AttachmentId('img1'), mediaType: 'image/png' as const, bytes: 5, width: 1, height: 1 }
    const adapter = new QianwenTokenPlanAdapter(credentials, settings, {
      fetchFn,
      attachments: { readImage: async ref => ({ ref, data: Buffer.from('hello') }), readImageRequest: vi.fn() },
    })
    const request = requestOptions({
      model, reasoningEffort: 'high', maxTokens: 393_216,
      messages: [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'image', attachment }] }],
      tools: [{ name: 'lookup', description: 'lookup', parameters: { type: 'object' } }],
    })
    for await (const chunk of adapter.stream(request)) void chunk

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]!
    expect(String(url)).toBe('https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/chat/completions')
    const body = JSON.parse(String(init?.body))
    expect(body).toMatchObject({
      model, reasoning_effort: 'high', max_completion_tokens: 393_216, stream: true,
      tools: [{ type: 'function', function: { name: 'lookup' } }], parallel_tool_calls: true,
    })
    expect(body.messages).toEqual([{ role: 'user', content: [
      { type: 'text', text: 'look' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,aGVsbG8=' } },
    ] }])
    for (const field of ['thinking_budget', 'thinking_display', 'preserve_thinking', 'enable_thinking', 'prompt_cache_options']) {
      expect(body).not.toHaveProperty(field)
    }
  })
  it('builds the configured request and emits encrypted replay plus disjoint usage',async()=>{
    const {backend,credentials,settings}=await stores()
    await credentials.write({apiKey:'sk-sp-secret',authenticatedAt:1})
    await settings.updateSettings({cacheTtl:'1h',defaultReasoningEffort:'high'})
    let body:Record<string,unknown>|undefined
    let authorization:unknown
    const fetchFn=vi.fn(async(_input:RequestInfo|URL,init?:RequestInit)=>{
      body=JSON.parse(String(init?.body));authorization=new Headers(init?.headers).get('authorization')
      return new Response(SSE,{status:200,headers:{'content-type':'text/event-stream'}})
    }) as typeof fetch
    const adapter=new QianwenTokenPlanAdapter(credentials,settings,{fetchFn})
    expect((await adapter.listModels()).map(model=>model.id)).toContain('qwen4-max')
    const chunks:StreamChunk[]=[]
    for await(const chunk of adapter.stream(requestOptions({sessionId:'qwen-session',reasoningEffort:'max',maxTokens:8192}))) chunks.push(chunk)
    expect(authorization).toBe('Bearer sk-sp-secret')
    expect(body).toMatchObject({model:'qwen4-max',reasoning_effort:'max',max_completion_tokens:8192,prompt_cache_options:{mode:'implicit',ttl:'1h'},thinking_display:'summarized',preserve_thinking:true})
    expect(body).not.toHaveProperty('thinking_budget')
    const finish=chunks.find(chunk=>chunk.type==='finish')
    expect(JSON.stringify(finish)).toContain('cipher')
    const usage=chunks.find(chunk=>chunk.type==='usage')
    expect(usage).toMatchObject({type:'usage',usage:{inputTokens:0,cacheReadTokens:1024,cacheWriteTokens:1024,outputTokens:20,reasoningTokens:10}})
    expect(chunks.map(chunk=>chunk.type).lastIndexOf('usage')).toBeLessThan(chunks.map(chunk=>chunk.type).lastIndexOf('finish'))
  })
  it('keeps an explicitly empty model selection and rejects missing credentials',async()=>{
    const {credentials,settings}=await stores()
    const adapter=new QianwenTokenPlanAdapter(credentials,settings,{fetchFn:vi.fn() as never})
    expect(await adapter.listModels()).toEqual([])
    await expect(async()=>{for await(const _ of adapter.stream(requestOptions())) void _}).rejects.toMatchObject({code:'MISSING_CREDENTIAL'})
    await settings.updateSettings({enabledModelIds:[]})
    expect(await adapter.listModels()).toEqual([])
  })
  it('treats a stream without a terminal event as truncated transport',async()=>{
    const {credentials,settings}=await stores()
    await credentials.write({apiKey:'sk-sp-secret',authenticatedAt:1})
    const fetchFn=async()=>new Response('data: '+JSON.stringify({choices:[{delta:{content:'partial'},finish_reason:null}]})+'\n\n',{status:200})
    const adapter=new QianwenTokenPlanAdapter(credentials,settings,{fetchFn:fetchFn as typeof fetch})
    await expect(async()=>{for await(const _ of adapter.stream(requestOptions())) void _}).rejects.toMatchObject({code:'TRANSPORT'})
  })
})

describe('Qwen routes same-origin mutations',()=>{
  async function setupRoutes() {
    const {backend,credentials,settings}=await stores()
    let handler:((req:unknown,res:unknown)=>Promise<void>)|undefined
    const ctx={webServer:{register(def:{handler:(req:unknown,res:unknown)=>Promise<void>}){handler=def.handler;return()=>undefined}},emit:vi.fn()}
    registerQianwenTokenPlanRoutes(ctx as never,credentials,settings)
    const invoke = async (method: string, route: string, body?: unknown, origin = 'http://127.0.0.1:3080') => {
      const req=Object.assign(new EventEmitter(),{method,url:'/qianwen-token-plan/api/'+route,headers:{host:'127.0.0.1:3080',origin},destroy:vi.fn()})
      let status=0;let responseBody=''
      const res={writeHead(code:number){status=code},end(body:string){responseBody=body}}
      const promise=handler!(req,res)
      if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
      req.emit('end')
      await promise
      return {status,body:JSON.parse(responseBody)}
    }
    return { backend, invoke, settings, emit: ctx.emit }
  }
  it('rejects a cross-site key write before touching credentials, then accepts loopback same origin',async()=>{
    const { backend, invoke } = await setupRoutes()
    const request = { apiKey: 'sk-sp-secret' }
    expect((await invoke('PUT', 'credentials', request, 'https://attacker.example')).status).toBe(403)
    expect(backend.value).toBeNull()
    expect((await invoke('PUT', 'credentials', request)).status).toBe(200)
    expect(backend.value?.apiKey).toBe('sk-sp-secret')
  })
  it('persists the 1214 selection and reports its own context override through status', async () => {
    const { invoke, settings, emit } = await setupRoutes()
    const id = 'deepseek-v4.1-flash-1214'
    const initial: QianwenStatusDto = (await invoke('GET', 'status')).body.value
    expect(initial.models).toHaveLength(24)
    expect(initial.models.find(model => model.id === id)).toMatchObject({
      enabled: true, supportsImages: true, contextWindow: 1_000_000, maxOutputTokens: 393_216,
    })

    const patch = { enabledModelIds: [id], contextWindowOverrides: { [id]: 512_000 } }
    const saved = await invoke('PATCH', 'settings', patch)
    expect(saved).toMatchObject({ status: 200, body: { ok: true } })
    expect(await settings.read()).toMatchObject(patch)
    expect(emit).toHaveBeenCalledWith('llm/adapters-updated')
    const status: QianwenStatusDto = (await invoke('GET', 'status')).body.value
    expect(status.models).toEqual(saved.body.value.models)
    expect(status.models.filter(model => model.enabled)).toMatchObject([{ id, contextWindow: 512_000, defaultContextWindow: 1_000_000 }])
    expect(status.models.find(model => model.id === 'deepseek-v4.1-flash-1017')?.contextWindow).toBe(1_000_000)
  })
})
