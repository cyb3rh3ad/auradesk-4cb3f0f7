# Audit: what could make AuraDesk fail, and the fix plan

I went through the pages, the backend functions, the database rules, the stored data, the payment flow and the packages. Calls and invite links held up. Everything below was confirmed by reading the code or querying the live data, not guessed.

## What I found

### A. Money leaks (fix first)

1. **Anyone can give themselves a paid plan for free.** The rule on the plans table lets each person edit their own row, including the plan name. Right now 5 of 7 accounts are on Professional and none has a payment record.
2. **Promo codes are readable by every signed-in person.** `VIP100` (100% off, lifetime) and `EARLYBIRD50` can be listed and used by anyone.
3. **The plan check trusts whatever identity it is told.** It reads the sign-in token without verifying it, so someone can pose as a paying customer and get their plan copied onto their own account. The "first owner" setup has the same flaw.
4. **AI usage limits are counted in the browser.** The weekly AI limit (15 free / 20 Advanced) is checked and increased by the app itself, so it can be skipped. The storage quota works the same way.
5. **The guide translator can be called by anyone on the internet**, without signing in, and uses your AI credits each time.
6. **Discount code use is never recorded for paid checkouts**, so "max uses" on a code does nothing.

### B. Things that will hurt real users

7. **No "forgot password".** Someone who forgets their password is locked out for good.
8. **No way to delete an account.** Required by EU privacy law and by Google Play for any app with accounts.
9. **After paying, people land on the front page**, not on their plan, and the new plan can take up to 5 minutes to show. The return address is missing the `#/` this app uses.
10. **Scheduled messages never send.** They are saved, but nothing ever delivers them.
11. **Meeting links are fake** (`https://meet.app/...` with random letters), pointing at a site that is not yours.
12. **Anyone can send a notification to any user** with any title and text. The notification sender does not check who is calling. That is a ready-made phishing tool.
13. **Chat files are public.** Anyone with the link can open a file sent in a private chat, without signing in.
14. **Chats stop at the newest 500 messages** with no way to load older ones; team channels stop at 100.
15. **Chat list previews can go blank** when one chat is much busier than the others.
16. **Team calls still ring through the old system**, which has the same clock problem I removed from 1-to-1 calls, so team call invites can be dropped.
17. **The installed app keeps backend answers for 24 hours.** Offline or on a bad connection it can show stale data, including after signing out and in as someone else.

### C. Things that will bite as you grow

18. **Messages have no lookup index.** Fine at 157 messages, slow at 100,000. 26 links between tables lack one, and 121 access rules redo their check for every row.
19. **Three dead call systems are still in the code** (old peer-to-peer, Daily, an earlier LiveKit version) plus the Daily function and key. They are not used, but they are where the old bugs came from.
20. **Outdated packages with known holes**: the phone app shell (critical), page routing, the backend client, form validation and charts. Build-only tools are also listed as app packages, which inflates the warning list.
21. **The desktop app turns off a browser safety check** (`webSecurity: false`).
22. **New accounts trigger the plan setup twice**, and three different lockfiles sit in the project.
23. **Only the call signals have automated tests.** Plans, limits and invites have none.
24. **Free plan promises 100 GB of storage and 5 GB chat uploads.** I am leaving both as they are because you asked to keep the file limit, but this is the largest future cost.

## Plan

### Step 1 — Close the money leaks
- Remove the right for people to edit their own plan; only the backend changes plans.
- Hide promo codes from everyone but the owner; codes are checked by the backend only.
- Make the plan check and the owner setup verify the sign-in properly.
- Count AI use and enforce the weekly limit on the backend; remove the browser's right to edit the counters.
- Require sign-in for the guide translator.
- Record discount code use when the payment is created.
- Review the 5 Professional accounts with you before changing any of them (see question below).

### Step 2 — Fix what users will hit
- Add "Forgot password?" on the sign-in screen and a page for choosing a new password.
- Add "Delete my account" in Settings, with a confirmation, removing the person's data.
- Fix the return address after payment and refresh the plan right away with a confirmation message.
- Deliver scheduled messages with a once-a-minute backend job.
- Replace the fake meeting link with a real link to the meeting in AuraDesk.
- Notification sender: require sign-in and only allow notifying people the sender can already reach.
- Make chat files private, opened through short-lived links for chat members only. Existing messages keep working.
- Add "load older messages" in chats and team channels.
- Fix the chat list preview.
- Move team call ringing onto the same system as 1-to-1 calls.
- Stop the installed app from keeping backend answers.

### Step 3 — Make it hold up at scale
- Add the missing indexes and speed up the access rules.
- Delete the three dead call systems, the Daily function and its key.
- Update the vulnerable packages and move build-only tools out of the app list.
- Turn the desktop safety check back on (tested with a call).
- Remove the duplicate signup trigger and the extra lockfiles.
- Add tests for: plan can't be self-edited, AI weekly limit, promo code rules, scheduled message delivery.

### Step 4 — Check
- Run each fix as a signed-out visitor, a free user and a paid user.
- Re-run the security and database checks and the call test.

## Technical details

- `user_subscriptions`: drop the UPDATE and INSERT policies for clients; writes only via service role in `check-subscription` / `activate-free-subscription`.
- `promo_codes`: drop "Anyone can view active promo codes"; `validate-promo-code` already uses the service role.
- `check-subscription`, `initialize-owner`: replace the hand-rolled `decodeJwt` with `auth.getUser()` (fallback `getClaims`), as in `livekit-token`.
- `ai_token_usage`, `file_storage_usage`: drop client INSERT/UPDATE; increment in `chat`, `ai-assistant`, `ai-auto-reply`, `summarize`, `process-transcript` and reject with 402 over the limit; storage usage via a trigger on `storage.objects` or a SECURITY DEFINER function.
- `send-push-notification`: verify caller, restrict targets with `can_see_user`; `CallContext` and `useMessages` already send the session token.
- `chat-files`: set bucket private, SELECT policy via `is_conversation_member((storage.foldername(name))[1]::uuid, auth.uid())`, render with `createSignedUrl`; keep stored paths, resolve old public URLs to paths in the client.
- Stripe: `success_url`/`cancel_url`/portal `return_url` → `${origin}/#/subscription?...`; Subscription page reads the param and calls `checkSubscription()`.
- Scheduled messages: `pg_cron` + `pg_net` calling a new `send-scheduled-messages` function with the cron secret.
- Password reset: `resetPasswordForEmail` with redirect to `/#/reset-password`, new public route; `main.tsx` already special-cases tokens in the hash, so the recovery token path needs the same handling.
- Account deletion: new `delete-account` function (service role `auth.admin.deleteUser`), plus `ON DELETE` handling for the three `help_requests` keys that currently block deletion.
- Indexes: `messages(conversation_id, created_at desc)`, `messages(sender_id)`, `channel_messages(channel_id, created_at desc)`, `conversation_members(user_id)`, `team_members(user_id)` and the remaining flagged keys; rewrite policies to `(select auth.uid())`.
- PWA: remove the `supabase.co` `runtimeCaching` entry in `vite.config.ts`.
- Remove: `src/components/{webrtc,daily,livekit}`, `useWebRTC`, `useDaily`, `useLiveKit`, `useTeamCallInvitations`, `IncomingTeamCallDialog`, `supabase/functions/daily-room`, `@daily-co/daily-js`; drop `app_config`, `qr_login_sessions`, `spatial_profiles` from the realtime publication.
- Packages: bump `@capacitor/*` > 8.3.4, `react-router-dom`, `@supabase/supabase-js`, `zod`, `recharts`; move `electron`, `electron-builder`, `concurrently`, `wait-on`, `@capacitor/cli` to devDependencies.
- Revoke EXECUTE on trigger-only functions (`handle_new_user`, `handle_updated_at`, `increment_promo_usage`, `initialize_user_subscription`, `update_conversation_timestamp`) and anon EXECUTE on the helper checks.

## Optional ideas
- Lower the free storage promise (100 GB) and chat upload size for free accounts.
- A payment webhook so plan changes apply instantly instead of on a timer.

## Not verified
- How many of the 5 Professional accounts are yours or testers'.
- Whether your push notification key was rotated after the earlier exposure.
- The phone and desktop builds; I only checked their settings files.
