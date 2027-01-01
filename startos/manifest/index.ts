import { setupManifest } from '@start9labs/start-sdk'
import { alpineRedis, applicationImage, debianPostgres } from '../release'

export const manifest = setupManifest({
  id: 'smartflowsocial',
  title: 'SmartFlowSocial',
  license: 'Unlicense',
  packageRepo: 'https://github.com/smartflowsocial/smartflowsocial-startos',
  upstreamRepo: 'https://github.com/smartflowsocial/smartflowsocial',
  marketingUrl: 'https://smartflow.social/',
  donationUrl: null,
  description: {
    short: { en_US: 'Nostr scheduling, analytics and Lightning campaigns' },
    long: {
      en_US:
        'Schedule Nostr posts, review content performance, and run Lightning-powered giveaways and contests on your server. Winner payouts can use a connected Lightning wallet. SmartFlowSocial is open source and public domain under the Unlicense. Sign in and approve posts with a NIP-07 or NIP-46 signer. Your private key stays in your signer.',
    },
  },
  volumes: ['postgres', 'redis', 'config'],
  images: {
    app: {
      source: { dockerTag: applicationImage },
      arch: ['x86_64', 'aarch64'],
    },
    postgres: {
      source: { dockerTag: debianPostgres },
      arch: ['x86_64', 'aarch64'],
    },
    redis: {
      source: { dockerTag: alpineRedis },
      arch: ['x86_64', 'aarch64'],
    },
  },
})
