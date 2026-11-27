export type Current = { sessionId: string; list: string[] }

declare module 'claude-code' {
  interface PluginState {
    'spectra-buttons': { current: Current }
  }
}
