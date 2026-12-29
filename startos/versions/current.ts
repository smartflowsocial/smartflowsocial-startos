import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.4:0',
  releaseNotes: {
    en_US:
      'Security update for public previews and wallet connections.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
