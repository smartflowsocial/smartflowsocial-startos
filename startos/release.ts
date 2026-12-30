// Populate this reference with the immutable public OCI index before publishing.
export const applicationTag = 'v1.0.9'
const applicationDigest =
  'sha256:03026d31a11a81580b4bf6226526584fdac295b34dae182b9d5d4852c0e9b936'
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
