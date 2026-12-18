// Study Buddy settings.
//
// WORKER_URL is the web address of your Cloudflare Worker, ending in /chat.
// Leave it empty ("") to run in Demo mode with sample replies.
// Example: "https://tideline-study-buddy.your-subdomain.workers.dev/chat"
// See DEPLOY.md, step 9.
window.STUDY_BUDDY_CONFIG = {
  WORKER_URL: "https://tideline-study-buddy.meadorjetton.workers.dev/chat",

  // Keep these in step with the Worker settings in worker/wrangler.toml.
  MAX_MESSAGE_CHARS: 500,
  MAX_HISTORY_MESSAGES: 12,
};
