import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.5:0',
  releaseNotes: {
    en_US: 'Security update for checkout, scheduled publishing and hosted media.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
