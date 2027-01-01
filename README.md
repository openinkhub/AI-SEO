# AI-SEO
AISEO

## Publish on openinkhub.io

Admin > **Publish on openinkhub.io** puts articles, guest posts and business profiles on the company website.

1. On GitHub, make a fine-grained personal access token for the repository `openinkhub.io` only, with the permission **Contents: Read and write**.
2. Save it in Admin > Global API Settings > "openinkhub.io website (GitHub)" and press Test. It is stored encrypted and never shown again.
3. Write the page, save it, then press "Publish on the website". The Engine commits `content/engine/<type>/<address>.json` (and the picture) to the website's `main` branch. Cloudflare tests and publishes the website, which takes a few minutes.

The Engine can only write in `content/engine/` and `static/images/engine/`. "Take off the website" deletes those files again. The rules are in `src/website-publish/website-rules.ts`; the website checks everything again in its own `tools/engine-content.mjs`.
