import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.7:0',
  releaseNotes: {
    en_US: 'Remove legacy server-stored remote signer fallback pairing profiles.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
