import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.6:0',
  releaseNotes: {
    en_US: 'Security update for media, link previews, browser requests and health monitoring.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
