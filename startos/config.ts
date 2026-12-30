import { randomBytes } from 'node:crypto'
import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from './sdk'

const secret = z.string().regex(/^[0-9a-f]{64}$/)
const secrets = FileHelper.json(
  { base: sdk.volumes.config, subpath: 'secrets.json' },
  z.object({
    databasePassword: secret,
    sessionSecret: secret,
    cronSecret: secret,
    metricsToken: secret,
    walletEncryptionKey: secret.optional(),
    broadcastUnsubscribeSecret: secret.optional(),
  }),
)

export async function readSecrets() {
  const values = await secrets.read().once()
  if (!values)
    throw new Error(
      'Installation secrets are missing. Restore the configuration volume.',
    )
  return values
}

export const seedSecrets = sdk.setupOnInit(async (effects, kind) => {
  const current = await secrets.read().once()
  if (!current && kind !== 'install') return
  if (current?.walletEncryptionKey && current.broadcastUnsubscribeSecret) return
  const generate = () => randomBytes(32).toString('hex')
  await secrets.write(effects, {
    ...(current ?? {
      databasePassword: generate(),
      sessionSecret: generate(),
      cronSecret: generate(),
      metricsToken: generate(),
    }),
    walletEncryptionKey: current?.walletEncryptionKey ?? generate(),
    broadcastUnsubscribeSecret: current?.broadcastUnsubscribeSecret ?? generate(),
  })
})

const { InputSpec, Value } = sdk
const text = (name: string, masked = false) =>
  Value.text({ name, required: false, default: null, masked })

const fields = {
  NOSTRMASH_BASE_URL: text('NostrMash HTTPS API URL'),
  NOSTRMASH_WS_URL: text('NostrMash compatibility WebSocket URL'),
  NOSTR_PUBLISHER_ALLOW_PRIVATE_RELAYS: text(
    'Private relay publishing (true to enable)',
  ),
  PRIMAL_UPSTREAM_URLS: text('Primal Cache WebSocket URLs (comma-separated)'),
  NOSTRMASH_API_TOKEN: text('NostrMash API token', true),
  NOSTRMASH_CREATOR_ANALYTICS_TOKEN: text(
    'NostrMash creator analytics token',
    true,
  ),
  NOSTRMASH_RELATIONSHIP_WITNESS_TOKEN: text(
    'NostrMash relationship witness token',
    true,
  ),
  STORAGE_ACCESS_KEY: text('Object storage access key', true),
  STORAGE_SECRET: text('Object storage secret', true),
  STORAGE_REGION: text('Object storage region'),
  STORAGE_BUCKET: text('Object storage bucket'),
  STORAGE_CDN_URL: text('Object storage public HTTPS base URL'),
  BLOSSOM_COMPAT_CDN_BASES: text('Blossom upload base to CDN base mappings'),
  BLASTR_ADMIN_URL: text('Blastr HTTPS base URL'),
  BLASTR_ADMIN_API_TOKEN: text('Blastr admin API token', true),
}
export const integrations = FileHelper.json(
  { base: sdk.volumes.config, subpath: 'integrations.json' },
  z.partialRecord(z.enum(Object.keys(fields)), z.string().nullable()),
)
export const configureIntegrations = sdk.Action.withInput(
  'configure-integrations',
  {
    name: 'Configure optional integrations',
    description:
      'Set providers for Nostr reads, object storage, or Blastr. Each setting is optional.',
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
    warning:
      'Changing configuration restarts SmartFlowSocial if it is running.',
  },
  InputSpec.of(fields),
  async () => (await integrations.read().once()) ?? {},
  async ({ effects, input }) => integrations.write(effects, input),
)
