# Study Buddy: The Dust Bowl

An AI study partner for grade 8 social studies, from Tideline Learning Studio. Students read a short, six-paragraph history of the Dust Bowl on the left and talk with a tutor on the right. The tutor only uses the reading, points to paragraph numbers like (para 3), asks guiding questions instead of handing over answers, and keeps replies short.

**Status: milestone 3 of 3, live.** The live site is <https://jettonmeador.github.io/tideline-study-buddy/> and the tutor runs through the Cloudflare Worker `tideline-study-buddy` at `https://tideline-study-buddy.meadorjetton.workers.dev/chat` (set in `js/config.js`). If the Worker can't be reached or the daily budget is used up, the page switches to **Demo mode** (labeled sample replies) by itself. Add `?demo` to the address to preview Demo mode without using the budget. Teachers: start with the [teacher guide](teacher.html). Setup: [DEPLOY.md](DEPLOY.md). Testing: [TEST-PLAN.md](TEST-PLAN.md).

**Milestone 3** fixed the two tutor-rules failures from the first live run. They are now enforced in code as well as in the prompt: citations always come out as (para N), and a student's name or school is never repeated back. It also added the automatic Demo fallback, the `?demo` preview, a Tideline footer on every page, share tags and a share image, noindex on every page, a "Before class" check in the teacher guide, and fixes from a student and teacher walk-through. The other additions were TEST-PLAN.md and checks that never touch the live Worker.

**Milestone 2** added the fact check ([SOURCES.md](SOURCES.md)), tappable bold words, Easier reading, "Work on" one paragraph, Save my study notes, the teacher guide, the $5 monthly spend limit step, broader Demo mode, and the laptop scrolling fix.

## What's here

| Path | What it is |
|---|---|
| `index.html` | The page: reading, illustrated header, and tutor chat |
| `teacher.html`, `css/teacher.css` | Teacher guide: a 3-minute before-class check, will/won't do, setup, cost, budget, classroom norms, privacy questions |
| `css/site.css` | The Tideline footer shared by both pages |
| `assets/share/study-buddy-share.png` | The 1200×630 image shown when the link is shared. Rebuild it with `npm run build:share` |
| `TEST-PLAN.md` | What's tested automatically, what to check by hand (Chromebook, phone, keyboard, screen reader), how to run the tutor rules workflow, and what to watch after the first class |
| `SOURCES.md` | The fact check: every claim in the reading, its source, and what changed |
| `css/app.css` | Project styles, built only from brand tokens |
| `js/reading.js` | The reading (standard and easier versions), bold-word definitions, key facts, and sources: one text shared by the page, Demo mode, and the tutor |
| `scripts/build-reading.mjs` | Builds the reading into `index.html` and `js/reading-data.js`. Run it after editing `js/reading.js` |
| `js/reading-data.js` | Generated copy of the reading for the page and Demo mode (don't edit by hand) |
| `js/app.js` | Chat, starters, citations, word cards, Easier reading, study notes, screen reader announcements, and the automatic Demo fallback |
| `js/mock.js` | Demo mode replies |
| `js/config.js` | `WORKER_URL`: the Worker's /chat address (empty means Demo mode) |
| `worker/` | Cloudflare Worker `tideline-study-buddy`: holds the API key, adds the tutor rules, enforces limits and the daily budget |
| `worker/src/prompt.js` | The tutor's rules (system prompt): judgment, such as ending every reply with a guiding question |
| `worker/src/safety.js` | The safety path: messages about being hurt or hurting someone get a fixed, pre-written reply (trusted adult, 988, 911), with no Claude call, before limits and the budget. Demo mode uses a copy |
| `worker/src/reply-rules.js` | Rules checked in code on every reply: (para N) citations, no names or schools repeated back, no quiz answer after a give-up, and a question at the end. The Worker asks Claude for one rewrite before fixing a reply itself |
| `tests/tutor-rules/` | 10 tricky student messages and the behavior expected for each, plus real replies saved from live runs (`checks.test.mjs`) |
| `tests/reading/` | Easier reading keeps every key fact, number, and date, with the same paragraph numbers |
| `tests/demo/` | Demo mode handles every starter for every paragraph, every bold word, off-topic messages, and short ones like "idk" or "ok" |
| `scripts/check-project.cjs` | The project check run by `npm run check` (see TEST-PLAN.md) |
| `scripts/build-share-image.cjs` | Draws the share image from the page's illustration |
| `DEPLOY.md` | Step-by-step setup for a teacher (GitHub Actions or a terminal) |
| `.github/workflows/deploy-worker.yml` | **Deploy the Study Buddy Worker**: tests, deploys the `tideline-study-buddy` Worker, stores the key, connects the page (run from the Actions tab) |
| `.github/workflows/tutor-rules.yml` | **Test the tutor's rules**: Demo mode on every push; the real tutor when run from the Actions tab |
| `CLAUDE.md`, `tokens.css`, `components.css`, `scripts/check-a11y.cjs` | Copied from the [Tideline brand kit](https://github.com/jettonmeador/tideline-brand-kit) (commit `2aea42c`). `tokens.css` adds a "Chat tutor" token group; `check-a11y.cjs` checks this site's page. |

## Publish the preview on GitHub Pages

1. On GitHub, open the repository's **Settings**, then **Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and **Save**.
3. In a few minutes the site is at `https://<your-github-name>.github.io/tideline-study-buddy/`.

With `WORKER_URL` empty it runs in Demo mode. To connect a tutor, follow [DEPLOY.md](DEPLOY.md).

Both pages carry `<meta name="robots" content="noindex, nofollow">`, so search engines that respect it won't list them. GitHub Pages can't send noindex headers, and a `robots.txt` only counts at the root of the domain, so the Markdown files (README, SOURCES and so on) are served without noindex. None of them hold private information.

## Privacy

- Students don't sign in, and the page asks for nothing about them.
- If a student types their name or school anyway, the tutor tells them they don't need to share it, and the Worker takes it back out of any reply.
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
npm run build:share         # redraw the share image after changing the illustration
```

None of these contact the live Worker. To test the real tutor, run the **Test the tutor's rules** workflow from the Actions tab (see [TEST-PLAN.md](TEST-PLAN.md#3-the-tutor-rules-workflow)).

`npm run test:worker` and `npm run test:worker:live` need `npm install` inside `worker/` first. The checks use Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`).

## Sources for the reading

The reading was written for this project and checked fact by fact against the National Weather Service, the Library of Congress, PBS American Experience, and the USDA. [SOURCES.md](SOURCES.md) lists every claim, its source, and the nine wordings that were corrected or made more careful in milestone 2. The same sources are linked at the end of the reading.
