import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.3:0',
  releaseNotes: {
    en_US:
      'Security update for Nostr sign-in. Sign in again after the upgrade.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
