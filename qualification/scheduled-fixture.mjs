import assert from 'node:assert/strict'
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { finalizeEvent, getPublicKey, verifyEvent } from 'nostr-tools'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Queue } from 'bullmq'
import Redis from 'ioredis'
import { WebSocket, WebSocketServer } from 'ws'

const [mode, fixtureKey, schedule] = process.argv.slice(2)
const key = Buffer.from(fixtureKey, 'hex')
const pubkey = getPublicKey(key)
const relay = 'ws://127.0.0.1:18550'
const contents = ['StartOS pending event through upgrade', 'StartOS second pending event through upgrade']
const draftContent = 'StartOS qualification draft'
const queueName = 'StartOS qualification queue'
const templateName = 'StartOS qualification template'

if (mode === 'relay') {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 18550 })
  server.on('listening', () => console.log('Isolated relay ready'))
  server.on('connection', socket => socket.on('message', raw => {
    const [type, event] = JSON.parse(String(raw))
    if (type === 'FIXTURE_DONE') {
      for (const client of server.clients) client.close()
      server.close()
      return
    }
    if (type !== 'EVENT') return
    const accepted = event.pubkey === pubkey && contents.includes(event.content) && verifyEvent(event)
    if (accepted) console.log('EVENT', event.id)
    socket.send(JSON.stringify(['OK', event.id, accepted, accepted ? '' : 'invalid fixture event']))
  }))
} else if (mode === 'finish') {
  const socket = new WebSocket(relay)
  socket.on('open', () => socket.send(JSON.stringify(['FIXTURE_DONE'])))
} else {
  let workerEnv
  for (const pid of readdirSync('/proc').filter(p => /^\d+$/.test(p))) {
    try {
      if (!readFileSync('/proc/' + pid + '/cmdline', 'utf8').split('\0').includes('./build/worker.js')) continue
      workerEnv = Object.fromEntries(readFileSync('/proc/' + pid + '/environ', 'utf8').split('\0')
        .filter(item => item.includes('=')).map(item => [item.slice(0, item.indexOf('=')), item.slice(item.indexOf('=') + 1)]))
      break
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  assert.ok(workerEnv?.DATABASE_URL && workerEnv?.REDIS_URL, 'Expected the package worker environment')
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: workerEnv.DATABASE_URL }) })
  const redis = new Redis(workerEnv.REDIS_URL, { maxRetriesPerRequest: null })
  const queue = new Queue('scheduled-posts', { connection: redis })
  try {
    const existing = await prisma.user.findFirst({ where: { npub: { in: [pubkey] } } })
    assert.ok(existing, 'Create the fixture account using browser sign-in first')
    const userId = existing.id
    const [{ legacy }] = await prisma.$queryRaw`
      SELECT EXISTS (SELECT FROM information_schema.columns WHERE
        table_schema = current_schema() AND table_name = 'User'
        AND column_name = 'primarySignerProfile') AS legacy
    `;
    assert.equal(legacy, false, 'Expected a baseline without server-stored pairing profiles')
    if (mode === 'seed') {
      const salt = randomBytes(32)
      const iv = randomBytes(12)
      const encryptionKey = pbkdf2Sync(workerEnv.SESSION_SECRET, salt, 100000, 32, 'sha512')
      const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
      const credential = 'nostr+walletconnect://' + 'a'.repeat(64) + '?relay=wss%3A%2F%2Fwallet.invalid&secret=' + 'b'.repeat(64)
      const encryptedNwc = Buffer.concat([Buffer.from([2]), salt, iv, cipher.update(credential), cipher.final(), cipher.getAuthTag()]).toString('base64')
      await prisma.user.update({
        where: { id: userId },
        data: { encryptedNwc, nwcEnabled: false, isEnabled: true, publishRelaySource: 'app', userRelays: [relay] },
      })
      const category = await prisma.queueType.create({ data: { name: queueName, scheduleConfig: {}, userId } })
      const draft = await prisma.post.create({
        data: { userId, currentState: 'DRAFT', postType: 'TEXT', content: draftContent },
      })
      await prisma.template.create({ data: { name: templateName, postId: draft.id, userId } })
      await redis.set('sfs-startos-qualification-queue', category.id)
      for (const [index, content] of contents.entries()) {
        const event = finalizeEvent({ kind: 1, created_at: Math.floor(Date.now() / 1000), tags: [], content }, key)
        const scheduledAtUtc = new Date(Number(schedule) + index * 2000)
        const post = await prisma.post.create({
          data: { userId, currentState: 'SCHEDULED', postType: 'TEXT', postKind: 'POST', content,
            signedEvent: event, signingState: 'signed', dependencyMode: 'standalone', scheduledAtUtc },
        })
        await queue.add('publish-post', { postId: post.id, userId, signedEvent: event }, {
          jobId: post.id, delay: Math.max(0, scheduledAtUtc.getTime() - Date.now()),
        })
      }
    }
    if (mode === 'wallet-apply' || mode === 'wallet-verify') {
      const flag = mode === 'wallet-apply' ? '--apply' : '--verify'
      const result = spawnSync(process.execPath, ['build/migrate-wallet-encryption.js', flag], {
        env: workerEnv, encoding: 'utf8', timeout: 90000,
      })
      assert.equal(result.status, 0, 'The bundled wallet migration must complete successfully')
      const outcomes = result.stdout.split('\n').filter(line => /^\{"current":[0-9]+,"pending":[0-9]+,"migrated":[0-9]+,"changed":[0-9]+,"unreadable":[0-9]+\}$/.test(line))
      assert.equal(outcomes.length, 1)
      console.log(outcomes[0])
    } else {
      const wallet = await prisma.user.findUniqueOrThrow({ where:{id:userId}, select:{encryptedNwc:true,nwcEnabled:true} })
      assert.equal(wallet.nwcEnabled, false)
      assert.equal(wallet.encryptedNwc.startsWith('nwc3.'), mode === 'published')
      if (mode === 'published') {
        const purposeKeys = [workerEnv.WALLET_ENCRYPTION_KEY, workerEnv.BROADCAST_UNSUBSCRIBE_SECRET]
        assert.ok(purposeKeys.every(value => /^[a-f0-9]{64}$/.test(value)))
        assert.equal(new Set([...purposeKeys, workerEnv.SESSION_SECRET]).size, 3)
      }
      const queues = await prisma.queueType.findMany({ where: { userId, name: queueName }, select: { id: true } })
      assert.equal(queues.length, 1)
      assert.equal(await redis.get('sfs-startos-qualification-queue'), queues[0].id)
      assert.equal(await prisma.post.count({ where: { userId, currentState: 'DRAFT', content: draftContent } }), 1)
      assert.equal(await prisma.template.count({ where: { userId, name: templateName } }), 1)
      const posts = await prisma.post.findMany({
        where: { userId, content: { in: contents } },
        select: { id: true, signedEvent: true, nostrEventId: true, currentState: true, scheduledAtUtc: true },
        orderBy: { content: 'asc' },
      })
      assert.equal(posts.length, 2)
      const keys = ['SESSION_SECRET', 'CRON_SECRET', 'METRICS_TOKEN', 'DATABASE_URL']
      for (const name of keys) assert.ok(workerEnv[name], 'Missing installation configuration ' + name)
      if (mode === 'published') keys.push('WALLET_ENCRYPTION_KEY', 'BROADCAST_UNSUBSCRIBE_SECRET')
      const secretHash = createHash('sha256').update(JSON.stringify(keys.map(name => workerEnv[name]))).digest('hex')
      const items = []
      for (const post of posts) {
        const job = await queue.getJob(post.id)
        if (mode === 'seed' || mode === 'pending') {
          assert.equal(post.currentState, 'SCHEDULED')
          assert.equal(await job?.getState(), 'delayed')
          assert.equal(job?.data.signedEvent.id, post.signedEvent.id)
        } else if (mode === 'published') {
          assert.equal(post.currentState, 'PUBLISHED')
          assert.equal(post.nostrEventId, post.signedEvent.id)
        }
        items.push({ id: post.id, event: post.signedEvent.id, date: post.scheduledAtUtc, state: post.currentState })
      }
      console.log(JSON.stringify({ items, secretHash, queueId: queues[0].id }))
    }
  } finally {
    await queue.close()
    redis.disconnect()
    await prisma.$disconnect()
  }
}
