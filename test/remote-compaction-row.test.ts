/** UI-only presentation tests for every provider that persists a remote compaction checkpoint. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { REMOTE_COMPACTION_ROW_KIND, RemoteCompactionRow, remoteCompactionDefinition } from '../src/client/common/remote-compaction-row.tsx'

const compactionItem = { type: 'compaction', id: 'cmp_1', encrypted_content: 'opaque-checkpoint' }
const nativeCompaction = { model: 'gpt-6.3-astra', scope: 'scope', item: compactionItem }

function nativeAnswer(provider = 'relayone', native: unknown = nativeCompaction) {
  return {
    type: 'assistant/message',
    seq: 42,
    time: 1,
    data: { message: { source: { kind: 'model', provider, model: 'gpt-6.3-astra', replayState: { response: { provider, nativeCompaction: native } } } } },
  }
}

function chatGptApiAnswer(provider = 'chatgpt-api', outputItems: unknown = [compactionItem]) {
  return {
    type: 'assistant/message',
    seq: 43,
    time: 2,
    data: { message: { source: { kind: 'model', provider, model: 'gpt-6.3-astra', replayState: { response: { provider, model: 'gpt-6.3-astra', outputItems } } } } },
  }
}

describe('远程压缩 UI 行', () => {
  it.each(['relayone', 'sub2api', 'codex-chatgpt'] as const)('从 %s 的 nativeCompaction 回放元数据派生独立聊天节点', provider => {
    const event = nativeAnswer(provider)
    expect(remoteCompactionDefinition.kind).toBe(REMOTE_COMPACTION_ROW_KIND)
    expect(remoteCompactionDefinition.kind).not.toBe('compaction')
    expect(remoteCompactionDefinition.match(event as never)).toEqual({ id: '42', role: 'start' })
    const context = {
      key: 'key', kind: REMOTE_COMPACTION_ROW_KIND, id: '42', matches: [],
      start: { event, role: 'start', location: { kind: 'unresolved' } },
      state: { seq: 42, time: 1, model: 'gpt-6.3-astra', provider }, current: new Map(),
    }
    expect(remoteCompactionDefinition.buildViewNode!(context as never)).toMatchObject({
      kind: REMOTE_COMPACTION_ROW_KIND, target: 'chat', anchorSeq: 42, visibility: 'visible',
      data: { seq: 42, time: 1, model: 'gpt-6.3-astra', provider },
    })
  })

  it('从 ChatGPT API 回答的 outputItems 压缩项派生节点，并接受旧的顶层信封', () => {
    expect(remoteCompactionDefinition.match(chatGptApiAnswer() as never)).toEqual({ id: '43', role: 'start' })
    const topLevel = chatGptApiAnswer()
    const event = { ...topLevel, data: { message: { source: { ...topLevel.data.message.source, replayState: { outputItems: [compactionItem] } } } } }
    expect(remoteCompactionDefinition.match(event as never)).toEqual({ id: '43', role: 'start' })
  })

  it('不匹配其他线路、其他事件或缺少有效加密项的伪造元数据', () => {
    expect(remoteCompactionDefinition.match(nativeAnswer('chatgpt-api') as never)).toBeNull()
    expect(remoteCompactionDefinition.match(chatGptApiAnswer('codex-chatgpt') as never)).toBeNull()
    expect(remoteCompactionDefinition.match(nativeAnswer('other') as never)).toBeNull()
    expect(remoteCompactionDefinition.match({ ...nativeAnswer(), type: 'compaction/summary' } as never)).toBeNull()
    expect(remoteCompactionDefinition.match(nativeAnswer('relayone', { ...nativeCompaction, item: { ...compactionItem, encrypted_content: '' } }) as never)).toBeNull()
    expect(remoteCompactionDefinition.match(chatGptApiAnswer('chatgpt-api', [{ type: 'message' }]) as never)).toBeNull()
    expect(remoteCompactionDefinition.match(nativeAnswer('codex-chatgpt', { model: 'gpt-6.3-astra' }) as never)).toBeNull()
  })

  it('用宿主主题的紧凑行展示压缩状态，不包含加密载荷或可点击的打开动作', () => {
    const cases = ['relayone', 'sub2api', 'codex-chatgpt', 'chatgpt-api'] as const
    const labels = { relayone: 'MOSSBRIDGE', sub2api: 'Sub2API', 'codex-chatgpt': 'Codex', 'chatgpt-api': 'ChatGPT API' }
    for (const provider of cases) {
      const data = { seq: 42, time: 1, model: 'gpt-6.3-astra', provider }
      const markup = renderToStaticMarkup(createElement(RemoteCompactionRow, {
        node: { data },
        t: (key: 'compactionRowTitle' | 'compactionRowSummary', params?: { provider?: string; model?: string }) =>
          key === 'compactionRowTitle' ? '上下文已压缩' : labels[provider] + ' 已自动压缩此前的上下文 · ' + params?.model,
      } as never))
      expect(markup).toContain('dshmc-compaction-row')
      expect(markup).toContain('data-remote-compaction-seq="42"')
      expect(markup).toContain('data-remote-compaction-provider="' + provider + '"')
      expect(markup).toContain('上下文已压缩')
      expect(markup).toContain(labels[provider])
      expect(markup).toContain('gpt-6.3-astra')
      expect(markup).not.toContain('opaque')
      expect(markup).not.toContain('<button')
    }
  })
})
