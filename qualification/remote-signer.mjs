import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'
import { finalizeEvent, generateSecretKey, getPublicKey, nip44, verifyEvent } from 'nostr-tools'
const { SFS_BROWSER, SFS_HOST, SFS_APP_PORT } = process.env
const { chromium } = await import(pathToFileURL(SFS_BROWSER))
const browser = await chromium.launch({
  executablePath:process.env.CHROME_BIN,
  args:['--host-resolver-rules=MAP '+SFS_HOST+' 127.0.0.1, MAP * ~NOTFOUND'],
})
const url = 'https://' + SFS_HOST + ':' + SFS_APP_PORT
const relay = 'wss://isolated-relay.invalid/'
const signerKey = generateSecretKey()
const signerPubkey = getPublicKey(signerKey)
const methods = new Set()
const subscriptions = new Map()
try {
  const context = await browser.newContext({ignoreHTTPSErrors:true})
  const page = await context.newPage()
  await page.routeWebSocket('wss://isolated-relay.invalid/**', ws => {
    const active = new Map()
    subscriptions.set(ws, active)
    ws.onClose(()=>subscriptions.delete(ws))
    ws.onMessage(raw => {
      const [type, arg, ...filters] = JSON.parse(String(raw))
      if (type==='REQ') {
        active.set(arg, filters)
        ws.send(JSON.stringify(['EOSE',arg]))
      } else if (type==='CLOSE') {
        active.delete(arg)
      } else if (type==='EVENT') {
        const request=arg
        assert.ok(verifyEvent(request))
        ws.send(JSON.stringify(['OK',request.id,true,'']))
        const conversationKey=nip44.v2.utils.getConversationKey(signerKey, request.pubkey)
        const {id,method,params}=JSON.parse(nip44.v2.decrypt(request.content,conversationKey))
        methods.add(method)
        const result = {
          connect: ()=>'ack',
          ping: ()=>'pong',
          get_public_key: ()=>signerPubkey,
          get_relays: ()=>'{}',
          sign_event: ()=>JSON.stringify(finalizeEvent(JSON.parse(params[0]),signerKey)),
        }[method]?.()
        const response=finalizeEvent({
          kind:24133,created_at:Math.floor(Date.now()/1000),tags:[['p',request.pubkey]],
          content:nip44.v2.encrypt(JSON.stringify({id,result,error:result ? undefined : 'unsupported fixture method'}),conversationKey),
        },signerKey)
        for (const [socket, requests] of subscriptions) {
          for (const [subscriptionId, filters] of requests) {
            if (filters.some(f=>!f['#p'] || f['#p'].includes(request.pubkey))) {
              socket.send(JSON.stringify(['EVENT',subscriptionId,response]))
            }
          }
        }
      }
    })
  })
  await page.goto(url + '/login', { waitUntil: 'domcontentloaded' })
  if (new URL(page.url()).pathname !== '/login') await page.goto(url, { waitUntil: 'domcontentloaded' })
  assert.equal(await page.evaluate(() => window.isSecureContext), true)
  await page.getByRole('button',{name:'Remote Signer'}).click({timeout:25000})
  const bunker = 'bunker://'+signerPubkey+'?relay='+encodeURIComponent(relay)
  await page.getByRole('textbox',{name:'Bunker input',exact:true}).fill(bunker,{timeout:15000})
  await page.getByRole('button',{name:'Connect',exact:true}).click()
  await page.waitForURL(/\/dashboard/, {timeout:45000})
  const session=(await context.cookies(url)).find(cookie=>cookie.name==='__session')
  assert.ok(session?.secure && session.httpOnly)
  assert.ok(methods.has('connect') && methods.has('get_public_key') && methods.has('sign_event'))
  console.log('Chrome verified NIP-46 remote sign-in over the isolated encrypted signer fixture on StartOS.')
} finally {
  console.log('Remote fixture methods:', [...methods].join(', '))
  await browser.close()
}
