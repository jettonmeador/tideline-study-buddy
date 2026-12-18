# Connect Study Buddy to Claude: a step-by-step guide for teachers

For what the tutor does, the cost for a class, classroom norms, and privacy questions for your district, see the [teacher guide](teacher.html).

Right now Study Buddy runs in **Demo mode**: the tutor gives pre-written sample replies. This guide connects it to Claude, the AI model, so it can really talk with your students.

You will set up a small **Cloudflare Worker**. Think of it as a locked mailbox between your web page and Claude. The page sends the student's message to the Worker, the Worker adds the tutor's rules and your private API key, asks Claude, and sends back the reply. Your key never appears in the web page, so students can't see or copy it.

**The Worker's name is `tideline-study-buddy`.** Its address will be `https://tideline-study-buddy.<your-subdomain>.workers.dev`, where `<your-subdomain>` is your Cloudflare account's workers.dev name (the same one any other Worker on your account uses). It won't touch other Workers on your account, such as one from an earlier copy of this project.

There are two ways to deploy:

- **[The quick way: GitHub Actions](#the-quick-way-github-actions)**, from your browser, with no installs. Use this if the project is on GitHub.
- **[Step by step on your computer](#step-1-get-the-project-onto-your-computer)** (steps 1 to 10), with a terminal.

Either way, do [step 6](#step-6-set-a-5-monthly-spend-limit-in-the-claude-console) (the $5 monthly spend limit) first.

**Time:** about 30 minutes, once (10 minutes the quick way).
**Cost:** Cloudflare's free plan is enough. Claude is paid by use (see step 5), with a $5 monthly cap you set in step 6.

---

## The quick way: GitHub Actions

The repository has two workflows that do the deploying and testing for you.

1. **Add three repository secrets.** On GitHub, open the repository's **Settings**, then **Secrets and variables**, then **Actions**, and choose **New repository secret** for each:

   | Name | What to paste |
   |---|---|
   | `ANTHROPIC_API_KEY` | A Claude API key (Claude Console, **API Keys**, **Create Key**) |
   | `CLOUDFLARE_API_TOKEN` | A Cloudflare API token: Cloudflare dashboard, **My Profile**, **API Tokens**, **Create Token**, use the **Edit Cloudflare Workers** template |
   | `CLOUDFLARE_ACCOUNT_ID` | Your Cloudflare account ID (Cloudflare dashboard, **Workers & Pages**, on the right side) |

   GitHub keeps secrets encrypted and hides them in logs. The workflow passes the Claude key straight to Cloudflare as a Worker secret; it never appears in the page or the repository.

2. **Check the settings** in `worker/wrangler.toml`: `ALLOWED_ORIGINS` (step 4) and the limits (step 5). The defaults suit one class on `https://jettonmeador.github.io`.
3. **Deploy.** Open the **Actions** tab, choose **Deploy the Study Buddy Worker**, then **Run workflow**. Leave **Connect the page** checked. The workflow:
   - runs the tests;
   - deploys the Worker named `tideline-study-buddy` (and refuses any other name, so it can't replace another Worker);
   - stores the Claude key as a Worker secret;
   - checks that the Worker turns away other websites;
   - puts the tutor's address in `js/config.js` and saves it to `main`, which turns off Demo mode.

   When it finishes, the run's summary shows the Worker's address. GitHub Pages updates the site within a few minutes.
4. **Test the tutor.** In **Actions**, choose **Test the tutor's rules**, then **Run workflow** with **What to test** set to `worker`. It sends the 10 tricky messages through your Worker (about 1 cent) and fails if any reply breaks a rule.
5. **Check it yourself** as in [step 10](#step-10-check-that-it-works).

To deploy again after changing the reading, the rules, or the limits, run **Deploy the Study Buddy Worker** again.

---

## What you need (step by step on your computer)

- [ ] A computer (Windows, Mac, or Linux) where you can install programs. A school Chromebook usually can't do this part; students only need Chromebooks to *use* the site.
- [ ] **Node.js** version 20 or newer. Download the "LTS" version from [nodejs.org](https://nodejs.org) and install it like any other program.
- [ ] A free **Cloudflare** account: [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
- [ ] A **Claude Console** account (Anthropic's developer site) with billing set up: [console.anthropic.com](https://console.anthropic.com).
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

**What does it cost?** Study Buddy uses Claude Haiku 5.5, Anthropic's lowest-cost model ($0.10 per million tokens read and $0.50 per million written, at the time of writing; a token is a piece of a word). One tutor reply costs about $0.0004 (sometimes less, when Claude can reuse the tutor's rules from the last reply), so $1.00 a day covers about 2,500 replies. A class of 30 students sending 20 messages each uses about $0.25. The [teacher guide](teacher.html#cost) shows the math.

The Worker's daily budget is the first safety net. Step 6 adds a second one at Anthropic.

## Step 6. Set a $5 monthly spend limit in the Claude Console

This is a hard ceiling that doesn't depend on the Worker at all. Even if a setting were wrong or the key leaked, Anthropic stops at $5 for the month.

1. Sign in to the [Claude Console](https://console.anthropic.com) (Anthropic's site for API keys and billing).
2. Go to **Settings**, then **Limits**. (If the menu looks different, look for **Spend limits** or **Usage limits** under Settings or Billing.)
3. Set the **monthly spend limit** to **$5** and save.
4. While you're there, add your school email for **usage notifications**, if the page offers them, so you hear about it before the limit is reached.

**Is $5 enough?** For one class, yes, with room to spare. A class of 30 students sending 20 messages each costs about $0.25, so $5 covers about 20 sessions like that a month. That's plenty for one class using it a few times a week; for a full session every school day, set $10. If you share Study Buddy with more classes, raise the limit a little at a time and watch **Usage** in the Console.

**What students see if the limit is reached:** Study Buddy can't get an answer, so the page shows a friendly "couldn't answer just now" notice. Nothing breaks, and no one is charged more. The limit resets at the start of the next month, or you can raise it.

Keep the Worker's daily budget (`DAILY_BUDGET_USD`, step 5) well below the monthly limit, so one busy day can't use up the month.

## Step 7. Add your Claude API key (as a secret)

1. In the [Claude Console](https://console.anthropic.com), go to **API Keys** and choose **Create Key**. Name it `study-buddy`. Copy the key.
2. In the terminal, run:

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```

3. When it asks, paste the key and press Enter. You won't see it as you paste; that's normal.

The key is now stored, encrypted, inside Cloudflare. **Never** put the key in `wrangler.toml`, `js/config.js`, an email, or a chat. If it ever leaks, delete it in the Claude Console and make a new one.

## Step 8. Deploy the Worker

```bash
npx wrangler deploy
```

At the end you'll see an address like:

```
https://tideline-study-buddy.your-subdomain.workers.dev
```

Copy it. The tutor's full address is that address with `/chat` on the end.

## Step 9. Connect the page to the Worker

Open `js/config.js` and put the address from step 8, with `/chat` on the end, between the quotation marks:

```js
WORKER_URL: "https://tideline-study-buddy.your-subdomain.workers.dev/chat",
```

Save the file, then upload it to GitHub (on the project's GitHub page, open `js/config.js`, choose the pencil icon, paste the change, and choose **Commit changes** to the `main` branch). GitHub Pages updates the site within a few minutes.

## Step 10. Check that it works

1. Open your site. The yellow **Demo mode** label should be gone. (To try the sample replies later without using the budget, add `?demo` to the address.)
2. Type `Quiz me` and press Enter. A reply that mentions a paragraph, like (para 1), means it's working.
3. Optional, but recommended before students use it: run the 10 tricky-message tests (see [tests/tutor-rules/README.md](tests/tutor-rules/README.md)):

   ```bash
   node tests/tutor-rules/run.mjs --worker https://tideline-study-buddy.your-subdomain.workers.dev/chat --origin https://your-name.github.io
   ```

   Run it from the main project folder (one level above `worker`). It uses 10 messages from the hourly limit.

---

## Day to day

- **See how much was used:** Claude Console, **Usage**. For the Worker itself: Cloudflare dashboard, **Workers & Pages**, `tideline-study-buddy`, **Metrics**.
- **Pause Study Buddy:** set `DAILY_BUDGET_USD = "0"` in `wrangler.toml` and deploy again (run `npx wrangler deploy`, or the **Deploy the Study Buddy Worker** workflow). Students see a short "resting" note and get sample replies (Demo mode) instead. Or set `WORKER_URL` back to `""` in `js/config.js` to return to Demo mode.
- **Change the reading or the rules:** the reading is in `js/reading.js` (then run `node scripts/build-reading.mjs` to update the page) and the tutor's rules are in `worker/src/prompt.js`. Deploy again after either change so the tutor sees it.
- **Turn it off for good:** run `npx wrangler delete --name tideline-study-buddy` in the `worker` folder (or delete `tideline-study-buddy` in the Cloudflare dashboard, under **Workers & Pages**), and delete the API key in the Claude Console. Check the name before you delete, so you don't remove a different Worker.

## What the Worker stores

No names, no messages, and no IP addresses. It keeps only:

- message counters for the current hour, under scrambled (hashed) IDs, deleted after the hour;
- a running dollar total for each day, kept for a week.

Students' chats exist only in their own browser tab and disappear when the tab closes. Cloudflare keeps standard request logs (time, status code) for a few days; the Worker never logs message text.

## Troubleshooting

| What you see | What to do |
|---|---|
| `npm` or `npx` "is not recognized" / "command not found" | Node.js isn't installed, or the terminal was open before you installed it. Install Node.js, close the terminal, and open a new one. |
| The **Demo mode** label appears after a message, and the chat says "Study Buddy can't reach the live tutor right now." | The page couldn't use the Worker, so it switched to sample replies (it tries the live tutor again after 2 minutes). To see why, run **Test the tutor's rules** with **What to test** set to `worker`: each failed case shows the Worker's own message. "This tutor only works on the Study Buddy page" means `ALLOWED_ORIGINS` doesn't match your site: check step 4 (no folder, no trailing `/`) and deploy again. "Study Buddy isn't set up yet" means the API key is missing or wrong: repeat step 7. If the tests pass but school Chromebooks still fall back, the school's web filter may be blocking `workers.dev`: ask IT to allow your Worker's address. |
| The chat says "The live tutor is resting for the rest of today." | The daily budget is used up, so students get sample replies until they reload after midnight UTC. Raise `DAILY_BUDGET_USD` and deploy again if you need more today. |
| Students on one network get "Your school has sent a lot of messages this hour." | Raise `IP_LIMIT_PER_HOUR` and deploy again. |
| `wrangler deploy` mentions Durable Objects or a plan | Durable Objects are on Cloudflare's free plan. Make sure you're signed in to the right account (`npx wrangler whoami`). |
| The deploy workflow says "Missing repository secrets" | Add the secrets it names (see [the quick way](#the-quick-way-github-actions)), then run it again. |
| The deploy workflow fails at "Deploy the Worker" with an authentication or permission error | The Cloudflare API token needs the **Edit Cloudflare Workers** template, and `CLOUDFLARE_ACCOUNT_ID` must be the account the token belongs to. Make a new token, update the secret, and run it again. |
| The deploy workflow fails at "Connect the page" | The `main` branch may be protected. Put the address from the run's summary in `js/config.js` yourself (step 9). |
| Still Demo mode after step 9 | Wait 5 minutes for GitHub Pages, then reload the page with Ctrl+Shift+R (Cmd+Shift+R on a Mac). |
