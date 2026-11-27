import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Current } from '../types'

const MAX = 9
// 清單綁著產生它的 session id：/clear、resume 之後 process 還在、state 也還在，
// 不比對的話會顯示上一個對話（或別的 space）的 change
const current = atom({ plugin: 'spectra-buttons', key: 'current' } as const, { sessionId: '', list: [] } as Current)
const clear = { sessionId: '', list: [] } as Current

// `/spectra-<skill>` 後面可帶一個參數（change 名、gl-<id>-…、#<id>）；只收 ASCII token，
// 避免把句子後面的中文一起吃進去
const SPECTRA = String.raw`(?<![\w/])\/(spectra-[a-z][a-z-]*)(?:[ \t]+(#?[A-Za-z0-9][\w.\-/#]*))?`
// `git push` 連同後面的 ASCII 參數（-u、origin、feat/x、HEAD:main…），遇到中文、反引號或換行就停
const GIT_PUSH = String.raw`(?<![\w/-])(git[ \t]+push(?:[ \t]+[A-Za-z0-9+\-][\w.\-/:+@=]*)*)`
const PATTERN = new RegExp(`${SPECTRA}|${GIT_PUSH}`, 'g')

export const extractCommands = (text: string): string[] => {
  const seen = new Set<string>()
  for (const m of text.matchAll(PATTERN)) {
    if (m[3]) {
      seen.add(m[3].replace(/[.,;:]+$/, '').replace(/[ \t]+/g, ' '))
      continue
    }
    const arg = m[2]?.replace(/[.,;:]+$/, '')
    seen.add(arg ? `/${m[1]} ${arg}` : `/${m[1]}`)
  }
  return [...seen].slice(0, MAX)
}

export const register: Register = on => {
  on('turn.complete', async ($, e, next) => {
    if (!e.agentId) {
      const sessionId = await $.session.id()
      // 中斷或出錯的回覆不可信，清掉，別讓上一輪的按鈕卡著
      const list = e.reason === 'answer' ? extractCommands(e.answer) : []
      await update($, current, () => ({ sessionId, list }))
    }
    return next(e)
  })

  // 送出新 prompt 代表已經往下走了，舊按鈕收掉
  on('prompt.submit', async ($, e, next) => {
    await update($, current, () => clear)
    return next(e)
  })

  // /clear、resume、離開：清掉，不帶進下一個對話
  on('session.end', async ($, e, next) => {
    await update($, current, () => clear)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { sessionId, list } = await read($, current)
    if (e.props.hasSurvey || e.props.isWorking || list.length === 0) return next(e)
    if (sessionId !== (await $.session.id())) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
        <Text dimColor>spectra:</Text>
        {list.map((cmd, n) => (
          <Button
            key={`cmd-${n}`}
            hotkey={String(n + 1)}
            plain
            onPress={() => void $.prompt.fill({ text: cmd })}
          >
            {cmd}
          </Button>
        ))}
        <Button key="dismiss" role="dismiss" dimColor onPress={() => void update($, current, () => clear)}>
          ✕
        </Button>
      </Box>
    )
  })
}
