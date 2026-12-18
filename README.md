# Study Buddy: The Dust Bowl

An AI study partner for grade 8 social studies, from Tideline Learning Studio. Students read a short, six-paragraph history of the Dust Bowl on the left and talk with a tutor on the right. The tutor only uses the reading, points to paragraph numbers like (para 3), asks guiding questions instead of handing over answers, and keeps replies short.

**Status: milestone 2 of 3.** The page works today in **Demo mode** (pre-written tutor replies, clearly labeled). The Claude-powered tutor is built and tested, and goes live once a Cloudflare account and an API key are set up: see [DEPLOY.md](DEPLOY.md). Teachers: start with the [teacher guide](teacher.html).

Milestone 2 added a fact check of the reading ([SOURCES.md](SOURCES.md)), tappable bold words with short definitions, an Easier reading switch, "Work on" a single paragraph with the starters, Save my study notes (a printable one-page sheet, made on the device), the teacher guide, a $5 monthly spend limit step in DEPLOY.md, much broader Demo mode, and a fix for the laptop layout scrolling away after sending a message.

## What's here

| Path | What it is |
|---|---|
| `index.html` | The page: reading, illustrated header, and tutor chat |
| `teacher.html`, `css/teacher.css` | Teacher guide: will/won't do, setup, cost, budget, classroom norms, privacy questions |
| `SOURCES.md` | The fact check: every claim in the reading, its source, and what changed |
| `css/app.css` | Project styles, built only from brand tokens |
| `js/reading.js` | The reading (standard and easier versions), bold-word definitions, key facts, and sources: one text shared by the page, Demo mode, and the tutor |
| `scripts/build-reading.mjs` | Builds the reading into `index.html` and `js/reading-data.js`. Run it after editing `js/reading.js` |
| `js/reading-data.js` | Generated copy of the reading for the page and Demo mode (don't edit by hand) |
| `js/app.js` | Chat, starters, citations, word cards, Easier reading, study notes, screen reader announcements |
| `js/mock.js` | Demo mode replies |
| `js/config.js` | `WORKER_URL`: empty means Demo mode |
| `worker/` | Cloudflare Worker `tideline-study-buddy`: holds the API key, adds the tutor rules, enforces limits and the daily budget |
| `worker/src/prompt.js` | The tutor's rules (system prompt) |
| `tests/tutor-rules/` | 10 tricky student messages and the behavior expected for each |
| `tests/reading/` | Easier reading keeps every key fact, number, and date, with the same paragraph numbers |
| `tests/demo/` | Demo mode handles every starter for every paragraph, every bold word, and common off-topic messages |
| `DEPLOY.md` | Step-by-step setup for a teacher (GitHub Actions or a terminal) |
| `.github/workflows/deploy-worker.yml` | **Deploy the Study Buddy Worker**: tests, deploys the `tideline-study-buddy` Worker, stores the key, connects the page (run from the Actions tab) |
| `.github/workflows/tutor-rules.yml` | **Test the tutor's rules**: Demo mode on every push; the real tutor when run from the Actions tab |
| `CLAUDE.md`, `tokens.css`, `components.css`, `scripts/check-a11y.cjs` | Copied from the [Tideline brand kit](https://github.com/jettonmeador/tideline-brand-kit) (commit `2aea42c`). `tokens.css` adds a "Chat tutor" token group; `check-a11y.cjs` checks this site's page. |

## Publish the preview on GitHub Pages

1. On GitHub, open the repository's **Settings**, then **Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and **Save**.
3. In a few minutes the site is at `https://<your-github-name>.github.io/tideline-study-buddy/`.

It runs in Demo mode until you follow [DEPLOY.md](DEPLOY.md).

## Privacy

- Students don't sign in, and the page asks for nothing about them.
- The chat lives only in the open browser tab. Closing the tab clears it.
- The page keeps one random ID in the tab's session storage (also cleared when the tab closes) so the Worker can count messages per visitor. It is not linked to the student.
- The Worker stores no message text, names, or IP addresses: only hashed hourly counters and a daily spending total.
- Save my study notes builds the sheet in the page and opens the browser's print dialog (Save as PDF works). Nothing is uploaded.

## Checks

```bash
npm install                 # once: axe-core for the accessibility checks
npm run check               # brand kit check (contrast + axe at 1280px and 390px), then the project check
npm test                    # reading, Demo mode, tutor-rules (demo), and Worker tests
npm run test:reading        # Easier reading keeps every key fact, number, and date
npm run test:demo           # Demo mode coverage
npm run test:worker         # Worker unit tests with fake requests (no key needed)
npm run test:worker:live    # the real Worker in Cloudflare's local runtime, with a fake Claude API
npm run test:tutor -- --demo   # the 10 tutor-rules cases against Demo mode
```

`npm run test:worker` and `npm run test:worker:live` need `npm install` inside `worker/` first. The checks use Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`).

## Sources for the reading

The reading was written for this project and checked fact by fact against the National Weather Service, the Library of Congress, PBS American Experience, and the USDA. [SOURCES.md](SOURCES.md) lists every claim, its source, and the nine wordings that were corrected or made more careful in milestone 2. The same sources are linked at the end of the reading.
