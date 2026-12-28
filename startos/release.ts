// Populate this reference with the immutable public OCI index before publishing.
export const applicationTag = 'v1.0.3'
const applicationDigest =
  'sha256:5f859c7df2cb061e536c8bf3a7884c45be84af9b42c3e4707b57fab5009236e0'
if (!/^sha256:[0-9a-f]{64}$/.test(applicationDigest)) {
  throw new Error(
    'Set the qualified SmartFlowSocial OCI index digest in startos/release.ts',
  )
}
export const applicationImage = `ghcr.io/smartflowsocial/smartflowsocial:${applicationTag}@${applicationDigest}`
export const debianPostgres =
  'postgres:17.12-bookworm@sha256:b05ed042e6779f57c6a9b67eb475035c254a7ac8b6dfb1280491aa5bd83da3b8'
export const alpineRedis =
  'redis:7.4.12-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe'
