import { vi } from 'vitest'

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createPortal } = await import('react-dom')
  return {
    IconWarningOutlineRegular: () => <span data-warning />,
    Toast: ({ text, tone, icon, onDone }: { text: string; tone?: 'success'; icon?: React.ReactNode; onDone: () => void }) =>
      createPortal(<button data-toast={tone ?? 'warning'} onClick={onDone}>{icon}{text}</button>, document.body),
  }
})
