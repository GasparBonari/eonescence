# Deployment

Eonescence is a static site: HTML, JavaScript (including one module Web Worker), CSS and an SVG favicon. It needs no server code, database, environment variables, accounts or API keys. Saves live in each visitor's browser (IndexedDB).

Nothing has been published. This page describes how to do it when you choose to. Keep Eonescence in its own repository and hosting project, separate from any other portfolio site and its deployment (docs/BRIEF.md).

## Build and check locally

```bash
npm ci
npm run check            # typecheck, lint, unit tests
npm run build            # typecheck, then the static build into dist/
npm run preview          # serves dist/ at http://localhost:4173
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e   # browser tests against the build
```

The build uses relative asset paths (`base: './'` in `vite.config.ts`), so `dist/` works at a domain root or under any subpath, such as `https://example.github.io/eonescence/`, without changes.

## What the host must do

- Serve the files in `dist/` as they are. There is no routing: everything is `index.html` plus files in `assets/`.
- Serve `.js` files as `text/javascript`. Every common static host does; the worker is loaded as a module and fails with the wrong type.
- HTTPS is recommended (every host below provides it), though the app doesn't depend on it.
- Optional: cache `assets/*` for a long time (file names contain a content hash) and `index.html` briefly, so new releases are picked up.

A world's seed and mode are in the URL (`?seed=…&mode=challenge`), so links to a specific world work on any host.

## Free hosts (no recurring cost)

Any of these serves `dist/` as is. None needs a paid plan for this project.

| Host                 | How                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| GitHub Pages         | Push the repository, then enable Pages with "GitHub Actions" as the source and add the workflow below. Served under `/<repository-name>/`. |
| Cloudflare Pages     | Connect the repository. Build command `npm run build`, output directory `dist`.                                                            |
| Netlify              | Connect the repository, or drag `dist/` onto the dashboard. Build command `npm run build`, publish directory `dist`.                       |
| Any static file host | Upload the contents of `dist/`.                                                                                                            |

### GitHub Pages workflow (not added to the repository)

Save as `.github/workflows/pages.yml` only when you want pushes to `main` to publish:

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - uses: actions/deploy-pages@v4
```

## After publishing

- Open the site in a private window: it should start straight into Riverbend, `?mode=challenge` should open The Long Dry and `?mode=winter` The Long Winter.
- Reload after a minute: the village goes on from its last save.
- Raising `ENGINE_VERSION` (src/sim/constants.ts) keeps visitors' villages: they come up to date when they open ("Raising the engine version" in ARCHITECTURE.md). Going back to an older build doesn't: villages saved since wait in the list until it is updated again.
