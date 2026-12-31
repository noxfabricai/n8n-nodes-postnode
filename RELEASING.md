# Release a version

A pushed tag such as `v0.1.0` publishes that version to npm, with a provenance statement that shows which commit it was built from. n8n requires this for verified nodes. A published version is final.

## Once, before the first release

npm can only trust a workflow for a package that exists. So a placeholder goes first, from your machine:

```bash
git clone https://github.com/noxfabricai/n8n-nodes-postnode.git
cd n8n-nodes-postnode
npm ci
npm login
npm version 0.0.1 --no-git-tag-version
npm run build
npm publish --ignore-scripts --access public
git checkout package.json package-lock.json
```

Then open the package on npmjs.com, **Settings > Trusted publishing**, and choose **GitHub Actions**:

| Field             | Value                |
| ----------------- | -------------------- |
| Organization      | `noxfabricai`        |
| Repository        | `n8n-nodes-postnode` |
| Workflow filename | `publish.yml`        |
| Environment       | leave empty          |
| Allowed actions   | `npm publish`        |

Release within two days, because npm drops a connection that is not used. After the first release, open **Settings > Publishing access**, choose the option that requires two-factor login and disallows tokens, and deprecate the placeholder:

```bash
npm deprecate n8n-nodes-postnode@0.0.1 "Placeholder. Use the latest version."
```

## Every release

1. In a pull request, change the version with `npm version 0.2.0 --no-git-tag-version`, and put the version and the date in `CHANGELOG.md`.
2. After the merge, tag it:

   ```bash
   git checkout main && git pull
   git tag v0.2.0 && git push origin v0.2.0
   ```

3. Wait for **Publish** under Actions, then run the check that n8n uses:

   ```bash
   npx @n8n/scan-community-package n8n-nodes-postnode
   ```

## Submit it to n8n

Verified nodes can be installed on n8n Cloud and are found in the node panel. Submit the package in the [n8n Creator Portal](https://creators.n8n.io/nodes) and choose that you represent the service. Until n8n has approved it, do not call it verified.
