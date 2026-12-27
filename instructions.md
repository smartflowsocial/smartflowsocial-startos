# Use SmartFlowSocial

Start the service and open SmartFlowSocial from **Interfaces** using trusted HTTPS. Install your
StartOS certificate authority in your client if the browser does not trust the address yet. Sign
in with a NIP-07 browser extension or NIP-46 remote signer. Approve sign-in and post signatures
in your signer. A scheduled post is sent to your selected relays after it has been signed.

PostgreSQL and Redis start before the database migration. The web app and publishing worker then
start in order. Check the service's health and logs when startup is incomplete.

**Configure optional integrations** under **Actions** to set your own NostrMash, Primal Cache,
object storage, or Blastr endpoints and credentials. These settings are optional. A compatible
Blossom provider and NWC wallet can be selected in the SmartFlowSocial settings.

Use StartOS **System → Backups** to back up or restore the service. Backups preserve the PostgreSQL
data, Redis jobs, and installation configuration. A test restore needs isolated relay and payment
traffic until you have reviewed pending jobs. Back up your external media separately.
