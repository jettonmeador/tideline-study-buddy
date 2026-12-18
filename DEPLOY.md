# Connect Study Buddy to Claude: a step-by-step guide for teachers

Right now Study Buddy runs in **Demo mode**: the tutor gives pre-written sample replies. This guide connects it to Claude, the AI model, so it can really talk with your students.

You will set up a small **Cloudflare Worker**. Think of it as a locked mailbox between your web page and Claude. The page sends the student's message to the Worker, the Worker adds the tutor's rules and your private API key, asks Claude, and sends back the reply. Your key never appears in the web page, so students can't see or copy it.

**Time:** about 30 minutes, once.
**Cost:** Cloudflare's free plan is enough. Claude is paid by use (see step 5).

---

## What you need

- [ ] A computer (Windows, Mac, or Linux) where you can install programs. A school Chromebook usually can't do this part; students only need Chromebooks to *use* the site.
- [ ] **Node.js** version 20 or newer. Download the "LTS" version from [nodejs.org](https://nodejs.org) and install it like any other program.
- [ ] A free **Cloudflare** account: [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
- [ ] An **Anthropic Console** account with billing set up: [console.anthropic.com](https://console.anthropic.com).
- [ ] This project's GitHub Pages site already published (see "Publish the preview" in [README.md](README.md)), so you know its address, for example `https://your-name.github.io`.

---

## Step 1. Get the project onto your computer

On the GitHub page for this project, choose **Code**, then **Download ZIP**. Unzip it somewhere easy to find, like your Documents folder.

(If you use Git, you can run `git clone` instead.)

## Step 2. Open a terminal in the `worker` folder

A terminal is a window where you type commands.

- **Windows:** open the unzipped folder, open the `worker` folder inside it, then click the address bar, type `cmd`, and press Enter.
- **Mac:** open **Terminal** (in Applications, Utilities). Type `cd ` (with a space), drag the `worker` folder onto the Terminal window, and press Enter.

Then install the Worker's tools:

```bash
npm install
```

This takes a minute. Warnings are normal; errors in red are not (see Troubleshooting).

## Step 3. Sign in to Cloudflare

```bash
npx wrangler login
```

A browser window opens. Sign in to Cloudflare and choose **Allow**. Then come back to the terminal.

## Step 4. Tell the Worker your site's address

Open `worker/wrangler.toml` in any text editor (Notepad, TextEdit, or VS Code). Find this line:

```toml
ALLOWED_ORIGINS = "https://jettonmeador.github.io"
```

Change it to your GitHub Pages address. Use only the start of the address: `https://`, your name, and `.github.io`. No folder name after it and no `/` at the end. The Worker refuses messages from every other website.

## Step 5. Choose your limits (optional)

The same file has the budget settings. The defaults are safe for a class:

| Setting | Default | What it does |
|---|---|---|
| `DAILY_BUDGET_USD` | `1.00` | Once this much has been spent today (counted in UTC time), Study Buddy stops answering until tomorrow. |
| `VISITOR_LIMIT_PER_HOUR` | `20` | Messages each student can send per hour. |
| `IP_LIMIT_PER_HOUR` | `400` | Messages your whole school network can send per hour (school Chromebooks usually share one network address). 400 fits about 30 busy students; raise it for more. |
| `MAX_MESSAGE_CHARS` | `500` | Longest message a student can send. |
| `MAX_TOKENS` | `350` | Longest reply the tutor can write (about 250 words; replies are usually much shorter). |

**What does it cost?** Study Buddy uses Claude Haiku 5.5, Anthropic's lowest-cost model ($0.10 per million tokens read and $0.50 per million written, at the time of writing; a token is a piece of a word). One tutor reply costs roughly $0.0003, so $1.00 a day covers about 3,000 replies. A class of 30 students sending 20 messages each uses about $0.20.

**Add a second safety net.** In the Anthropic Console, go to **Settings**, then **Limits**, and set a monthly spend limit, for example $10. Even if something went wrong with the Worker, Anthropic would stop at that amount.

## Step 6. Add your Claude API key (as a secret)

1. In the [Anthropic Console](https://console.anthropic.com), go to **API Keys** and choose **Create Key**. Name it `study-buddy`. Copy the key.
2. In the terminal, run:

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```

3. When it asks, paste the key and press Enter. You won't see it as you paste; that's normal.

The key is now stored, encrypted, inside Cloudflare. **Never** put the key in `wrangler.toml`, `js/config.js`, an email, or a chat. If it ever leaks, delete it in the Anthropic Console and make a new one.

## Step 7. Deploy the Worker

```bash
npx wrangler deploy
```

At the end you'll see an address like:

```
https://study-buddy-dust-bowl.your-name.workers.dev
```

Copy it. The tutor's full address is that address with `/chat` on the end.

## Step 8. Connect the page to the Worker

Open `js/config.js` and put the address from step 7, with `/chat` on the end, between the quotation marks:

```js
WORKER_URL: "https://study-buddy-dust-bowl.your-name.workers.dev/chat",
```

Save the file, then upload it to GitHub (on the project's GitHub page, open `js/config.js`, choose the pencil icon, paste the change, and choose **Commit changes** to the `main` branch). GitHub Pages updates the site within a few minutes.

## Step 9. Check that it works

1. Open your site. The yellow **Demo mode** label should be gone.
2. Type `Quiz me` and press Enter. A reply that mentions a paragraph, like (para 1), means it's working.
3. Optional, but recommended before students use it: run the 10 tricky-message tests (see [tests/tutor-rules/README.md](tests/tutor-rules/README.md)):

   ```bash
   node tests/tutor-rules/run.mjs --worker https://study-buddy-dust-bowl.your-name.workers.dev/chat --origin https://your-name.github.io
   ```

   Run it from the main project folder (one level above `worker`). It uses 10 messages from the hourly limit.

---

## Day to day

- **See how much was used:** Anthropic Console, **Usage**. For the Worker itself: Cloudflare dashboard, **Workers & Pages**, `study-buddy-dust-bowl`, **Metrics**.
- **Pause Study Buddy:** set `DAILY_BUDGET_USD = "0"` in `wrangler.toml` and run `npx wrangler deploy` again. Students see a friendly "resting" message. Or set `WORKER_URL` back to `""` in `js/config.js` to return to Demo mode.
- **Change the reading or the rules:** the reading is in `js/reading.js` (then run `node scripts/build-reading.mjs` to update the page) and the tutor's rules are in `worker/src/prompt.js`. Run `npx wrangler deploy` after either change so the tutor sees it.
- **Turn it off for good:** run `npx wrangler delete` in the `worker` folder, and delete the API key in the Anthropic Console.

## What the Worker stores

No names, no messages, and no IP addresses. It keeps only:

- message counters for the current hour, under scrambled (hashed) IDs, deleted after the hour;
- a running dollar total for each day, kept for a week.

Students' chats exist only in their own browser tab and disappear when the tab closes. Cloudflare keeps standard request logs (time, status code) for a few days; the Worker never logs message text.

## Troubleshooting

| What you see | What to do |
|---|---|
| `npm` or `npx` "is not recognized" / "command not found" | Node.js isn't installed, or the terminal was open before you installed it. Install Node.js, close the terminal, and open a new one. |
| The site says "This tutor only works on the Study Buddy page." | `ALLOWED_ORIGINS` doesn't match your site. Check step 4 (no folder, no trailing `/`), then `npx wrangler deploy` again. |
| The site says "Study Buddy isn't set up yet." | The API key is missing or wrong. Repeat step 6, then try again. |
| The site says "Study Buddy is resting for the rest of today." | The daily budget is used up. It resets at midnight UTC, or raise `DAILY_BUDGET_USD` and deploy again. |
| Students on one network get "Your school has sent a lot of messages this hour." | Raise `IP_LIMIT_PER_HOUR` and deploy again. |
| `wrangler deploy` mentions Durable Objects or a plan | Durable Objects are on Cloudflare's free plan. Make sure you're signed in to the right account (`npx wrangler whoami`). |
| Still Demo mode after step 8 | Wait 5 minutes for GitHub Pages, then reload the page with Ctrl+Shift+R (Cmd+Shift+R on a Mac). |
