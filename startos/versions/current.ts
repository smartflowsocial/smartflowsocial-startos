import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '1.0.9:0',
  releaseNotes: {
    en_US: 'Separate wallet encryption from session signing and reduce sensitive data in diagnostics.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
