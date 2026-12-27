# SmartFlowSocial for StartOS

Candidate service wrapper targeting StartOS 0.4.3 on x86-64 and ARM64. Platform qualification
and a public release are pending. It uses the official application image for the migration, web,
and worker processes. PostgreSQL and Redis are private to the service. The SDK typecheck, lint,
bundling, and signed ARM64 and x86-64 qualification builds passed with local application images.
StartOS installation, TLS, signer, lifecycle, and backup checks remain incomplete.

## Build and sideload a candidate

1. Install Start CLI 3.0.0, Docker Engine 28.1 or later, Node.js, npm, Make, and jq following the
   [StartOS packaging setup](https://docs.start9.com/packaging/environment-setup.html).
2. From a new parent directory, run `start-cli s9pk init-workspace` and clone this package
   repository inside it. In [startos/release.ts](startos/release.ts), set the application tag and
   digest to the same
   immutable upstream release's public OCI index. Obtain both from the app release's **Publish
   stable OCI index** Actions summary. Update the StartOS version in
   [startos/index.ts](startos/index.ts) to the application version plus a StartOS package revision.
   Keep the service ID, data volumes, and version history stable across releases.
3. Run `npm ci`, `npx tsc --noEmit`, and `make`. The two architecture-specific artifacts are
   `smartflowsocial_x86_64.s9pk` and `smartflowsocial_aarch64.s9pk`.
4. Sign each final artifact using a protected package signing identity with
   `start-cli --id-key-path /path/to/identity s9pk sign <file.s9pk>`. Verify the signer fingerprint,
   record SHA-256 checksums, and publish the signing public key via a trusted project channel.
5. On a disposable StartOS device choose **Sideload** in the top navigation. Select the matching
   `.s9pk`, verify the package's signing identity, install, and start SmartFlowSocial. Follow the
   [platform qualification procedure](https://github.com/smartflowsocial/smartflowsocial/blob/distribution/self-host-platforms/docs/getting-started/native-packages.md).

## Distribution

After runtime qualification, attach the signed `.s9pk` files and checksums to an immutable package
release here. Users can follow the same [StartOS sideload flow](https://docs.start9.com/start-os/0.4.3.x/sideloading.html)
without a separate registry. Record the SmartFlowSocial tag, commit, image index digest, and package
signer in the package release notes.

The [Start9 Community Registry submission process](https://docs.start9.com/packaging/publishing.html)
starts by emailing the public package repository and qualification evidence to Start9. Follow their
community-beta review and promotion flow for later releases.
