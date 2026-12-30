import { integrations, readSecrets } from './config'
import { sdk } from './sdk'

export const port = 3000
export const postgresMount = '/var/lib/postgresql/data'
export const postgresSubpath = '/pgdata'

export const main = sdk.setupMain(async ({ effects }) => {
  const secrets = await readSecrets()
  const settings = await integrations.read().const(effects)
  const optionalEnv = Object.fromEntries(
    Object.entries(settings ?? {}).flatMap(([key, value]) =>
      value ? [[key, value]] : [],
    ),
  )
  const env = {
    ...optionalEnv,
    NODE_ENV: 'production',
    SFS_DEPLOYMENT_MODE: 'self_hosted',
    DATABASE_URL: `postgresql://smartflow:${secrets.databasePassword}@127.0.0.1:5432/smartflow`,
    REDIS_URL: 'redis://127.0.0.1:6379',
    SESSION_SECRET: secrets.sessionSecret,
    WALLET_ENCRYPTION_KEY: secrets.walletEncryptionKey ?? '',
    BROADCAST_UNSUBSCRIBE_SECRET: secrets.broadcastUnsubscribeSecret ?? '',
    CRON_SECRET: secrets.cronSecret,
    METRICS_TOKEN: secrets.metricsToken,
    REFERRAL_PAYOUTS_ENABLED: 'false',
    PORT: String(port),
    HOST: '0.0.0.0',
  }

  const postgres = sdk.SubContainer.of(
    effects,
    { imageId: 'postgres' },
    sdk.Mounts.of().mountVolume({
      volume: sdk.volumes.postgres,
      subpath: null,
      mountpoint: postgresMount,
      readonly: false,
    }),
    'postgres-sub',
  )
  const redis = sdk.SubContainer.of(
    effects,
    { imageId: 'redis' },
    sdk.Mounts.of().mountVolume({
      volume: sdk.volumes.redis,
      subpath: null,
      mountpoint: '/data',
      readonly: false,
    }),
    'redis-sub',
  )
  const app = sdk.SubContainer.of(
    effects,
    { imageId: 'app' },
    sdk.Mounts.of(),
    'app-sub',
  )
  const ready = (
    subcontainer: typeof app,
    display: string,
    command: string[],
  ) => ({
    display,
    gracePeriod: 30_000,
    fn: async (abort: AbortSignal) => {
      const { exitCode } = await subcontainer.exec(command, { abort })
      return exitCode === 0
        ? { result: 'success' as const, message: `${display} is ready` }
        : { result: 'failure' as const, message: `${display} is unavailable` }
    },
  })

  return sdk.Daemons.of(effects)
    .addDaemon('postgres', {
      subcontainer: postgres,
      exec: {
        command: sdk.useEntrypoint([
          'postgres',
          '-c',
          'listen_addresses=127.0.0.1',
        ]),
        env: {
          PGDATA: postgresMount + postgresSubpath,
          POSTGRES_USER: 'smartflow',
          POSTGRES_DB: 'smartflow',
          POSTGRES_PASSWORD: secrets.databasePassword,
        },
        runAsInit: true,
      },
      ready: ready(postgres, 'PostgreSQL', [
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'smartflow',
        '-d',
        'smartflow',
      ]),
      requires: [],
    })
    .addDaemon('redis', {
      subcontainer: redis,
      exec: {
        command: sdk.useEntrypoint([
          'redis-server',
          '--bind',
          '127.0.0.1',
          '--appendonly',
          'yes',
        ]),
        cwd: '/data',
        runAsInit: true,
      },
      ready: ready(redis, 'Redis', ['redis-cli', 'ping']),
      requires: [],
    })
    .addOneshot('migrate', {
      subcontainer: app,
      exec: {
        command: [
          'node',
          './node_modules/prisma/build/index.js',
          'migrate',
          'deploy',
        ],
        cwd: '/myapp',
        env,
      },
      requires: ['postgres', 'redis'],
    })
    .addDaemon('web', {
      subcontainer: app,
      exec: { command: ['node', './build/server.js'], cwd: '/myapp', env },
      ready: ready(app, 'SmartFlowSocial web', [
        'wget',
        '-q',
        '-O',
        '/dev/null',
        `http://127.0.0.1:${port}/healthcheck`,
      ]),
      requires: ['migrate'],
    })
    .addDaemon('worker', {
      subcontainer: app,
      exec: { command: ['node', './build/worker.js'], cwd: '/myapp', env },
      ready: ready(app, 'SmartFlowSocial worker', [
        'wget',
        '-q',
        '-O',
        '/dev/null',
        'http://127.0.0.1:3011/healthcheck',
      ]),
      requires: ['web'],
    })
})
