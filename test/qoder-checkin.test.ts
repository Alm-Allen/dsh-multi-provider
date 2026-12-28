/**
 * 每日签到（领 Credits）的客户端：URL 按区域、头不带签名、解析宽容但绝不编造成功。
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  claimQoderCampaign,
  listQoderCampaigns,
  parseQoderCampaigns,
  qoderCheckinCampaignDto,
  qoderCheckinHeaders,
  qoderCheckinUrl,
  readQoderUmidIdentity,
} from '../src/host/qoder/checkin.ts'

describe('Qoder 签到', () => {
  it('域名按区域走 1.2.6 的签到主机，路径与上游记录一致', () => {
    expect(qoderCheckinUrl('global', 'campaigns')).toBe('https://center.qoder.sh/sash/api/v1/me/campaigns')
    expect(qoderCheckinUrl('cn', 'campaigns')).toBe('https://gateway.qoder.com.cn/sash/api/v1/me/campaigns')
    expect(qoderCheckinUrl('global', { claim: 'c-1' })).toBe(
      'https://center.qoder.sh/sash/api/v1/me/campaigns/c-1/claim',
    )
  })

  it('头是 device token + 客户端身份，没有签名头', () => {
    const headers = qoderCheckinHeaders({ accessToken: 'jt-x' })
    expect(headers.authorization).toBe('Bearer jt-x')
    expect(headers['cosy-clienttype']).toBeTruthy()
    expect(Object.keys(headers).some((name) => name.toLowerCase().includes('sign'))).toBe(false)
  })


  it('UMID 按账号区域读取：CN 读 ~/.qoder-cn/umid-cache-v2.json，全球读 ~/.qoder/umid-cache.json', () => {
    const home = mkdtempSync(path.join(os.tmpdir(), 'qoder-umid-'))
    mkdirSync(path.join(home, '.qoder-cn'), { recursive: true })
    mkdirSync(path.join(home, '.qoder'), { recursive: true })
    writeFileSync(path.join(home, '.qoder-cn', 'umid-cache-v2.json'), JSON.stringify({
      info: { machineCode: 'CN-CODE', machineToken: 'CN-TOKEN', machineType: 'CN-TYPE' },
    }))
    writeFileSync(path.join(home, '.qoder', 'umid-cache.json'), JSON.stringify({
      info: { machineCode: 'GLOBAL-CODE', machineToken: 'GLOBAL-TOKEN', machineType: 'GLOBAL-TYPE' },
    }))
    const env = { HOME: home, USERPROFILE: '' } as NodeJS.ProcessEnv
    expect(readQoderUmidIdentity('cn', env)).toEqual({ machineCode: 'CN-CODE', machineToken: 'CN-TOKEN', machineType: 'CN-TYPE' })
    expect(readQoderUmidIdentity('global', env)).toEqual({ machineCode: 'GLOBAL-CODE', machineToken: 'GLOBAL-TOKEN', machineType: 'GLOBAL-TYPE' })
    const cnHeaders = qoderCheckinHeaders({ accessToken: 'jt-x', region: 'cn' }, env)
    expect(cnHeaders['cosy-machinecode']).toBe('CN-CODE')
    expect(cnHeaders['cosy-machinetoken']).toBe('CN-TOKEN')
    expect(cnHeaders['cosy-machineid']).toBeUndefined()
  })

  it('列表解析：只认 campaigns 这一个键，其余字段缺就不编', () => {
    // 别的键里同样有带 id 的对象（placements[].commands[]），一律不当活动。
    const payload = {
      data: {
        campaigns: [{ id: 'c-1', name: '每日签到', benefit: { kind: 'CREDITS', amount: 100 } }, { name: '没有 id' }],
        placements: [{ id: 'p-1', commands: [{ id: 'cmd-1' }] }],
      },
    }
    expect(parseQoderCampaigns(payload)).toEqual([{ id: 'c-1', name: '每日签到', rewardCredits: 100 }])
    expect(parseQoderCampaigns(null)).toEqual([])
    expect(qoderCheckinCampaignDto({ id: 'c-1', name: '每日签到', state: 'available', rewardCredits: 100 }))
      .toEqual({ id: 'c-1', title: '每日签到', claimed: false, rewardCredits: 100 })
    expect(qoderCheckinCampaignDto({ id: 'c-2', state: 'claimed' })).toMatchObject({ title: 'c-2', claimed: true })
  })

  it('领取：POST 到 claim 路径并带回 grantId', async () => {
    const seen: Array<{ url: string; method?: string }> = []
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ url: String(input), method: init?.method })
      return Response.json({ grantId: 'g-9', credits: 100 })
    }) as unknown as typeof fetch
    const result = await claimQoderCampaign({ accessToken: 'jt-x', region: 'cn' }, 'c-1', { fetchFn })
    expect(seen).toEqual([{ url: 'https://gateway.qoder.com.cn/sash/api/v1/me/campaigns/c-1/claim', method: 'POST' }])
    expect(result).toEqual({ campaignId: 'c-1', grantId: 'g-9', rewardCredits: 100 })
  })

  it('上游报错就上抛，不返回一个假的成功', async () => {
    const fetchFn = (async () => new Response('window not open', { status: 400 })) as unknown as typeof fetch
    await expect(listQoderCampaigns({ accessToken: 'jt-x', region: 'global' }, { fetchFn }))
      .rejects.toThrow(/check-in listing failed \(400\)/)
    await expect(claimQoderCampaign({ accessToken: 'jt-x', region: 'global' }, 'c-1', { fetchFn }))
      .rejects.toThrow(/claim failed \(400\)/)
  })
})
