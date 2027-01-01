import { useCallback, useEffect, useRef, useState } from 'react'
import { IconWarningOutlineRegular, Toast } from '@deepseek-ai/dsh-client-ui-primitives'

// 仅用于操作回执，表单校验、账户状态和需要用户处理的诊断留在原处。
export function useOperationToast() {
  const sequence = useRef(0)
  const [notice, setNotice] = useState<{ id: number; text: string; success: boolean }>()
  const notify = useCallback((text: string | null, success = true) => {
    setNotice(text ? { id: ++sequence.current, text, success } : undefined)
  }, [])
  const toast = notice && <Toast key={notice.id} text={notice.text}
    {...(notice.success ? { tone: 'success' as const } : { icon: <IconWarningOutlineRegular />, holdMs: 6000 })}
    onDone={() => setNotice(current => current === notice ? undefined : current)} />
  return { notify, toast }
}

// 两次测试即使延迟和文案一样，也会返回不同的结果对象；无关刷新不能重播。
export function ConnectionToast({ result, text }: { result: { connected: boolean }; text: string }) {
  const { notify, toast } = useOperationToast()
  useEffect(() => { notify(text, result.connected) }, [notify, result, text])
  return toast ?? null
}
