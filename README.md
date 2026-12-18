# Study Buddy: The Dust Bowl

An AI study partner for grade 8 social studies, from Tideline Learning Studio. Students read a short, six-paragraph history of the Dust Bowl on the left and talk with a tutor on the right. The tutor only uses the reading, points to paragraph numbers like (para 3), asks guiding questions instead of handing over answers, and keeps replies short.

**Status: milestone 1 of 3.** The page works today in **Demo mode** (pre-written tutor replies, clearly labeled). The Claude-powered tutor is built and tested, and goes live once a Cloudflare account and an API key are set up: see [DEPLOY.md](DEPLOY.md).

## What's here

| Path | What it is |
|---|---|
| `index.html` | The page: reading, illustrated header, and tutor chat |
| `css/app.css` | Project styles, built only from brand tokens |
| `js/reading.js` | The reading and its sources: one text shared by the page and the tutor |
| `js/app.js` | Chat, starters, citations, screen reader announcements |
| `js/mock.js` | Demo mode replies |
| `js/config.js` | `WORKER_URL`: empty means Demo mode |
| `worker/` | Cloudflare Worker: holds the API key, adds the tutor rules, enforces limits and the daily budget |
| `worker/src/prompt.js` | The tutor's rules (system prompt) |
| `tests/tutor-rules/` | 10 tricky student messages and the behavior expected for each |
| `DEPLOY.md` | Step-by-step setup for a teacher |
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

## Checks

```bash
npm install                 # once: axe-core for the accessibility checks
npm run check               # brand kit check (contrast + axe at 1280px and 390px), then the project check
npm run test:worker         # Worker unit tests with fake requests (no key needed)
npm run test:worker:live    # the real Worker in Cloudflare's local runtime, with a fake Claude API
npm run test:tutor -- --demo   # the 10 tutor-rules cases against Demo mode
```

`npm run test:worker` and `npm run test:worker:live` need `npm install` inside `worker/` first. The checks use Playwright with Chromium (`npm i --no-save playwright && npx playwright install chromium`).

## Sources for the reading

The reading was written for this project and checked against:

- National Weather Service (NOAA), "The Black Sunday Dust Storm of April 14, 1935": <https://www.weather.gov/oun/events-19350414>
- PBS American Experience, *Surviving the Dust Bowl* features ("Black Sunday", "Mass Exodus from the Plains", "Hugh Hammond Bennett"): <https://www.pbs.org/wgbh/americanexperience/features/dust-bowl-black-sunday/>
- USDA Natural Resources Conservation Service, "A Brief History of NRCS": <https://www.nrcs.usda.gov/about/history/brief-history-nrcs>
- Library of Congress, Worlds Revealed blog, "Climate Migrants of the 1930s Dust Bowl" (2023): <https://blogs.loc.gov/maps/2023/12/climate-migrants-of-the-1930s-dust-bowl/>
- USDA Forest Service, Northern Research Station, Prairie States Forestry Project highlight (2018): <https://www.fs.usda.gov/nrs/highlights/2018/307>
- National Drought Mitigation Center, University of Nebraska–Lincoln, "The Dust Bowl": <https://drought.unl.edu/dustbowl/>

Where sources disagree, the reading says so or stays general: migration counts ("historians' counts differ"), who first wrote "dust bowl" (the reading says Geiger's news story *used* the words; some accounts credit his editor), and the exact date of Bennett's testimony ("in the spring of 1935").
