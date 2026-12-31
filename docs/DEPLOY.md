# Deploying Monelle to Vercel

A step-by-step guide for putting Monelle online. It takes about 30 minutes. You do the clicking; nothing here needs the terminal except one optional step.

Vercel’s free **Hobby** plan is for personal, non-commercial projects. Once Monelle has real users, or you charge for it, Vercel requires the **Pro** plan (paid, per team member). Check Vercel’s current pricing before launch.

---

## 1. Put the code on GitHub

You already do this with GitHub Desktop: make sure the latest commit is pushed (**Push origin**).

## 2. Create the Vercel project

1. Go to vercel.com and sign in with your GitHub account.
2. **Add New… → Project**, choose the `mona` repository, then **Import**.
3. Vercel detects the build on its own. Leave **Framework Preset**, **Build Command** and **Output Directory** as they are.
4. Don’t deploy yet: open **Environment Variables** first (next step).

## 3. Environment variables

Add each of these in the Vercel project (**Settings → Environment Variables**). Use the values from your `.env.local`, except where it says to make new ones.

| Name | Where it comes from | Secret? |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env.local` | No (safe in the browser) |
| `VITE_SUPABASE_ANON_KEY` | `.env.local` | No (safe in the browser) |
| `SUPABASE_SERVICE_ROLE_KEY` | `.env.local` | **Yes** |
| `ANTHROPIC_API_KEY` | `.env.local` | **Yes** |
| `VITE_VAPID_PUBLIC_KEY` | new set for production (see below) | No |
| `VAPID_PRIVATE_KEY` | new set for production | **Yes** |
| `VAPID_SUBJECT` | your site address, e.g. `https://mona-yourname.vercel.app` | No |
| `CRON_SECRET` | new set for production | **Yes** |
| `MONA_AI_MONTHLY_CAP_USD`, `MONA_PLUS_MONTHLY_CAP_USD` | optional: Ask Monelle cost cap per person a month, default `1.5` free and `4` with Plus | No |
| `MONA_APP_DAILY_CAP_USD`, `MONA_APP_MONTHLY_CAP_USD` | optional: Ask Monelle stops answering everyone when all questions together cost this much today (UTC) or this month, default `20` and `300`. Keep them above `ALERT_AI_DAILY_USD` and `ALERT_AI_MONTHLY_USD` | No |
| `MONA_AI_PER_MONTH`, `MONA_PLUS_PER_MONTH` | optional: Ask Monelle questions a calendar month, default `30` free and `100` with Plus | No |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | optional: Plaid → **Developers → Keys**. Without them, Connect your bank says "Coming soon" | Yes (the secret) |
| `PLAID_ENV` | optional: `sandbox` (Plaid's test banks, the default) or `production` (real banks, after Plaid approves you) | No |
| `RESEND_API_KEY` | optional, for the daily alert email (step 11): Resend → **API Keys → Create API key**, with **Sending access** only | **Yes** |
| `ALERT_EMAIL_TO` | optional: your own email address, where the alert goes | No |
| `ALERT_EMAIL_FROM` | optional: an address on your verified Resend domain, e.g. `Monelle alerts <alerts@yourdomain.com>` | No |
| `ALERT_AI_DAILY_USD`, `ALERT_AI_MONTHLY_USD` | optional: email you when Ask Monelle costs more than this in a day or a month, all users together. Default `5` and `100` | No |

Do **not** add `SUPABASE_DB_URL` to Vercel. It’s only for applying migrations from your computer.

**Making production push keys** (optional terminal step, recommended): in the Monelle folder, run

```bash
node scripts/setup-push.mjs --file .env.production.local --subject https://your-site-address
```

It writes a fresh `VITE_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` and `CRON_SECRET` into `.env.production.local` without printing them. Open that file, copy each value into Vercel, then delete the file. (If you skip this, you can reuse the values from `.env.local`.)

Mark the secret ones as **Sensitive** in Vercel so they can’t be read back later.

## 4. Deploy

Click **Deploy**. When it finishes, Vercel shows your address, like `https://mona-yourname.vercel.app`.

## 5. Tell Supabase about the new address

In Supabase (**Authentication → URL Configuration**):

1. **Site URL**: your Vercel address.
2. **Redirect URLs**: add `https://your-address/**`. Keep `http://localhost:3000/**` for local work. The `**` matters: password reset links come back as `/auth/callback?next=reset`, and an address without it doesn't match them.

Without this, email confirmation links and Google sign-in would send people back to localhost.

If you use **Google sign-in**: in Google Cloud Console, the OAuth client’s authorised redirect URI stays the Supabase one (`https://<project>.supabase.co/auth/v1/callback`). Nothing changes there.

Also check **Authentication → Multi-Factor**: **TOTP (App Authenticator)** must be enabled for two-step sign-in. It is on by default.

## 6. Sign-in emails (Resend)

Supabase sends the sign-in emails: **Confirm your email** when she signs up, **Reset your password**, and **Change your email address**. Monelle’s own code sends only early access invitations (below) and the alert email to you (reminders are phone notifications).

Supabase’s built-in sender is only for testing: it sends very few emails an hour and may only deliver to your own team’s addresses. So Supabase sends through **Resend**, a separate email service. **Keep the Resend account and its API key.** If either goes, sign-up confirmations and password resets stop arriving, and the app shows no error.

Any email service with SMTP settings would work (Postmark, Amazon SES, Mailgun); Resend is the one set up now.

**Where the settings are**

- **Resend** (resend.com): **Domains** lists the domain the emails come from. It must say **Verified**, or emails land in spam. **API Keys** holds the key Supabase uses.
- **Supabase**: **Authentication → Emails → SMTP settings**:

| Field | Value |
|---|---|
| Sender email | an address on your verified domain, e.g. `hello@yourdomain.com` |
| Sender name | e.g. `Monelle` (see the privacy note below) |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | the Resend API key (Supabase hides it once saved; paste a new key to replace it) |

**Moving to a new domain**

1. In Resend, open **Domains → Add domain** and enter the new domain. Resend shows a few DNS records: add each one at the company where you bought the domain. Wait until Resend says **Verified**.
2. In Supabase, **Authentication → Emails → SMTP settings**: change **Sender email** to an address on the new domain and tap **Save changes**. Host, port, username and password stay the same.
3. Update the **Site URL** and **Redirect URLs** to the new domain (step 5), so the links in emails open the right site.
4. On the sign-in page, tap **Forgot your password?** and ask for a link to your own email. Check it arrives, isn’t in spam, and its link opens the new domain on the **Choose a new password** page.
5. Remove the old domain from Resend only once the new one works.

**Privacy note**

Someone else may see her inbox. The wording of these emails is in Supabase under **Authentication → Emails → Templates**. Keep the subject lines and the sender name neutral (for example “Confirm your email”, not “Confirm your Monelle account”), as Monelle’s notifications are.

**Limits**

Resend’s free plan caps emails a day and a month. That is plenty for a beta; check Resend’s current plans before a launch.

**Early access invitations**

People join the list at `/early-access`. Inviting them is done from your computer, in the Monelle folder. Nothing is sent or changed unless you add `--yes`.

First, add two lines to `.env.local`: `RESEND_API_KEY` (a Resend key with **Sending access**) and `INVITE_EMAIL_FROM` (for example `Monelle <hello@yourdomain.com>`, on your verified domain).

| To | Run |
|---|---|
| See how many are waiting | `npm run early-access` |
| Invite the 10 who have waited longest | `npm run early-access -- invite 10 --yes` |
| Invite one person, such as someone's trusted helper | `npm run early-access -- invite --email name@example.com --yes` |
| Let only invited people create an account | `npm run early-access -- close --yes` |
| Let anyone create an account again | `npm run early-access -- open --yes` |

An invitation works for 14 days, and only with the email it was sent to. While sign-up is closed, a trusted helper without an account needs an invitation too. Invitations count towards Resend's daily limit, which password reset emails share, so keep each batch small.

## 7. Check where the server runs

Your Supabase database is in Tokyo (`ap-northeast-1`), and `vite.config.ts` already tells Vercel to run Monelle’s server in Tokyo too (`hnd1`), because every page talks to the database. After the first deploy, **Settings → Functions** should show Tokyo. If you ever move the database, change the region in `vite.config.ts` to match.

## 8. Check the daily jobs

`vite.config.ts` asks Vercel to call two jobs once a day:

- `/api/cron/reminders` at 14:00 UTC (6pm in Dubai, 9am in New York): the phone reminders.
- `/api/cron/alerts` at 06:00 UTC: the alert email to you (step 11). It leaves out errors from tests and from your own computer.

Reminders are only sent from the live site on Vercel. If you move Monelle to another host, change `isHosted()` in `src/lib/server-env.server.ts` or no reminders will go out.

After deploying, **Settings → Cron Jobs** should list both. Vercel sends your `CRON_SECRET` with each run; anyone else gets “Unauthorized”. Each runs once a day, which the Hobby plan allows.

## 9. Try it

On your phone:

1. Open your Vercel address in Safari or Chrome. Create an account and go through onboarding.
2. **Add to Home Screen** (iPhone: Share → Add to Home Screen). Open Monelle from the new icon.
3. Profile → **Two-step sign-in**: turn it on with an authenticator app. Sign out and back in: it should ask for the code.
4. Profile → **Reminders**: turn them on, then **Send a test**. A notification should arrive with no amounts.
5. Profile → **Discreet mode**: the tab and the app name become “Notes”. (An app already on the home screen keeps its name; remove and re-add it.)
6. Tap **Quick exit**: you should land on a weather search.

## 10. Where to look when something goes wrong

- **Errors**: Supabase → Table Editor → `error_reports`. Amounts, emails and long numbers are removed before saving, and reports are deleted after 90 days.
- **Server logs**: Vercel → your project → **Logs**.
- **Ask Monelle spend**: Supabase → `ai_usage` (cost per request).

## 11. Get told when something breaks

So you hear about a problem before a user does.

**An email when something needs a look.** Add `RESEND_API_KEY`, `ALERT_EMAIL_TO` and `ALERT_EMAIL_FROM` (step 3), then redeploy. Every morning at 06:00 UTC Monelle checks the last 24 hours. It emails you only for:

- **a real failure**: something someone asked for didn’t work because of us (saving, loading their numbers, setup, documents, Ask Monelle, signing in, **Delete my data**), reminders or a bank connection failed, or someone saw “Something went wrong”
- **a small problem that keeps happening**: 5 times in a day, or on 3 of the last 7 days, or 10 small errors of any kind in a day
- **AI cost** over your alert amounts

The email says what happened and what to do, usually: copy it into Claude Code. If it only happened before the latest update, it says it may already be fixed. Small one-off errors, and bad connections on their side, stay in `error_reports` without an email. It also checks that errors can still be saved, and emails you if they can’t. It can’t tell you when Monelle itself is completely down, or when this email’s own settings are missing: that’s what the uptime check below is for, and why it’s worth tapping **Run** (see below) after you change a setting. The email only has counts, page names and dollar totals: never anything a user wrote or entered.

To test it: in Vercel, **Settings → Cron Jobs**, find `/api/cron/alerts` and tap **Run**. If something needs a look, the email arrives within a minute. If nothing does, no email comes: the run’s log shows `"sent":false`, and `"configured":true` means your settings are in place.

**An uptime check.** `https://your-site/api/health` answers `{"ok":true}` when Monelle is running and can reach the database. Sign up for a free uptime monitor (for example UptimeRobot or Better Stack), add a check for that address every 5 minutes, and set it to email you when it fails. It shows nothing about users.

**Automatic checks on GitHub.** Every push to `main` runs the types, lint, unit tests (including the money numbers), a production build and a security check of the packages Monelle ships (`.github/workflows/ci.yml`). In GitHub Desktop, after **Push origin**, open the repository on github.com: a green tick next to the latest commit means it passed, a red cross means look before deploying. To be emailed when it fails: github.com → your picture → **Settings → Notifications → Actions**, tick **Email** for failed workflows.

The browser tests and the data-safety tests aren't in the automatic checks yet, because they use a real Supabase project. Once you have a separate test project, they can be added.

**Spend limits on your accounts.** These stop a surprise bill, whatever happens in the code:

- Anthropic: console.anthropic.com → **Settings → Limits**: set a monthly spend limit.
- Vercel: **Settings → Billing → Spend Management** (Pro plan): set a limit and an alert.
- Supabase: **Organization → Billing**: keep the **Spend Cap** on.

## 12. Undo a bad release

If something breaks right after a push, go back to the last version that worked. It takes under a minute and needs no code.

1. Vercel → your project → **Deployments**.
2. Find the last deployment from before the problem (it says **Ready**, with the commit message you recognise).
3. Tap **⋯** next to it → **Instant Rollback** (or **Promote**) → confirm.

Monelle is back on that version straight away. The broken commit is still on GitHub: fix it there and push again; the next push becomes the live version as usual.

Rolling back only changes the code. If the release also changed the database (a new file in `supabase/migrations/`), the database stays changed: tell Claude Code what happened before rolling back, so the older code and the newer database still fit together.

## 13. If a key leaks

If a secret key was shared by mistake (pasted in a chat, a screenshot, a commit, an email), replace it straight away. Make the new key first, put it in Vercel, redeploy, and only then delete the old one, so Monelle never stops working.

| Key | Make a new one | Then |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → **Project Settings → API Keys** → create a new **secret** key | Put it in Vercel and `.env.local`, redeploy, then delete the old key in Supabase. This is the most important one: it can read every user's data. |
| `ANTHROPIC_API_KEY` | console.anthropic.com → **API Keys → Create Key** | Put it in Vercel and `.env.local`, redeploy, then **Disable** the old key. |
| `RESEND_API_KEY` | Resend → **API Keys → Create API key** (Sending access) | Put it in Vercel, redeploy, then delete the old key in Resend. |
| `CRON_SECRET` | any new long random value (Terminal: `openssl rand -hex 32`) | Put it in Vercel and redeploy. Nothing else to delete. |
| `PLAID_SECRET` | Plaid → **Developers → Keys → Rotate** | Put it in Vercel, redeploy. |
| `VAPID_PRIVATE_KEY` (with `VITE_VAPID_PUBLIC_KEY`) | `node scripts/setup-push.mjs` | Put both in Vercel, redeploy. Phones that had reminders on stop getting them until she turns reminders on again in Profile. Only do this if the private key really leaked. |
| Database password (`SUPABASE_DB_URL`) | Supabase → **Project Settings → Database → Reset database password** | Update `.env.local`. It isn't in Vercel. |

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are public on purpose (every visitor's browser has them), so they don't need replacing.

After replacing a key, check: `https://your-site/api/health` says `{"ok":true}`, and no alert email comes the next morning.

## Before inviting real users

From `docs/BUILD_PLAN.md`, still to do:

- An independent security review of the Row-Level Security policies and server routes.
- A lawyer reviews and completes the privacy policy (`/privacy`) and terms (`/terms`), and the Learn content. Fill in every `[bracket]`.
- Decide how you’ll help someone who loses the phone with their authenticator app (the code page tells them to contact support from their account email).
- Apply to a bank-data provider early (approval can take weeks).
- Move to Vercel Pro and a paid Supabase plan (daily backups, no pausing) before launch. Then test a restore once: restore a backup into a new Supabase project and check you can sign in and see your data.
- Give Supabase your own address, such as `auth.monelle.app`, so the links in sign-in emails don't start with `cwbfxcoqcevowadfhzfj.supabase.co`. Someone who checks links before tapping them could find that worrying. It's a paid Supabase add-on: $10 a month, only on a paid plan, and not covered by the spend cap. Set it up in Supabase's project settings under **Custom domains**. Then add the new address to the Google and Apple sign-in settings, and change `VITE_SUPABASE_URL` in Vercel and redeploy.
- Create a separate Supabase project for tests, so the tests never touch real users' data.
- Set up the alert email, the uptime check and the spend limits (step 11).
- Read steps 12 and 13 once, so you know where Instant Rollback is and what to do if a key leaks.
- DMARC for monelle.app is `p=quarantine` (since December 2026), so fake emails that look like they're from monelle.app go to spam. After a few weeks of 0 fails in Cloudflare → **Email → DMARC Management**, change it to `p=reject` in **DNS → Records** (the `_dmarc` TXT record), so fakes are blocked completely.
- Check the Resend plan covers your expected sign-ups, and that the sign-in email templates are neutral (step 6).
