import { buildManifest, VersionGraph } from '@start9labs/start-sdk'
import { configureIntegrations, readSecrets, seedSecrets } from './config'
import { port, postgresMount, postgresSubpath } from './main'
import { manifest as sdkManifest } from './manifest'
import { sdk } from './sdk'
import { current } from './versions/current'

export { main } from './main'

const versionGraph = VersionGraph.of({ current, other: [] })
const dependencies = sdk.Dependencies.of()
export const actions = sdk.Actions.of().addAction(configureIntegrations)

export const manifest = buildManifest({
  versionGraph,
  manifest: sdkManifest,
  dependencies,
  i18n: { defaultLang: 'en_US' },
})

const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const host = sdk.MultiHost.of(effects, 'web')
  const origin = await host.bindPort(port, { protocol: 'http' })
  return [
    await origin.export([
      sdk.createInterface(effects, {
        name: 'SmartFlowSocial',
        id: 'web',
        description: 'Open SmartFlowSocial over trusted HTTPS.',
        type: 'ui',
        masked: false,
        schemeOverride: null,
        username: null,
        path: '',
        query: {},
      }),
    ]),
  ]
})

const { createBackup, restoreInit } = sdk.setupBackups(async () =>
  sdk.Backups.withPgDump({
    imageId: 'postgres',
    dbVolume: 'postgres',
    mountpoint: postgresMount,
    pgdataPath: postgresSubpath,
    database: 'smartflow',
    user: 'smartflow',
    password: async () => (await readSecrets()).databasePassword,
  })
    .addVolume('redis')
    .addVolume('config'),
)

export { createBackup }
export const init = sdk.setupInit(
  restoreInit,
  versionGraph,
  seedSecrets,
  setInterfaces,
  actions,
  dependencies,
)
export const uninit = sdk.setupUninit(versionGraph)
