import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.2:1',
  releaseNotes: {
    en_US:
      'Preserves the initial installation and adds an opt-in for private Nostr relays.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
