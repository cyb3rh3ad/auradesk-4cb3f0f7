
## Team invite links
- Invite links are `<origin>/#/join/<code>` built only by `buildInviteLink` in `src/lib/invite.ts`. Why: hash routing, and desktop/phone builds have no shareable origin of their own.
- Joining by link goes through the `accept_team_invite` database function, never a direct insert into `team_members`. Why: the insert policy only allows owners and admins.
- A signed-out visitor's invite code is kept in localStorage and consumed by `PendingInviteHandler` after sign-in. Why: every sign-in path (email, Google, QR) lands in the protected area.

## Access rules
- Profiles and presence are readable only for yourself and people `can_see_user` allows (friends, shared team, shared conversation). Look up a stranger by exact username/email only through `find_user_by_handle`. Why: a blanket "signed in" rule exposed everyone's data to any sign-up.
- `qr_login_sessions` and `app_config` have no browser read access; the QR screen polls `claim_qr_login_session` with its own secret, and edge functions use the service role. Why: both hold login or signing secrets.
- Chat uploads must use the path `<conversation>/<user id>/<file>`. Why: the upload rule checks the second folder against the uploader.

## Calls
- Team calls start with `startTeamCall` in `CallContext` (call key `team:<team id>`, room `team-call-<id>`); there is no separate team ringing. Why: the old per-team channels dropped invitations.
- Every call (chat, team, voice channel, meeting) renders `HybridCallRoom` → `LiveKitCallRoom`; never add another media stack. Why: the old peer-to-peer and Daily paths were the source of failed calls.
- Ringing uses one realtime channel per person (`callUserTopic`) with signals sent by `httpSend`; rules and timings live in `src/lib/callSignals.ts`. Why: per-conversation channels missed new conversations and device-clock checks dropped invitations.
- The call room must stay mounted while a call is active (hide it, don't unmount), and only a hang-up ends a call; a dropped connection rejoins. Why: unmounting disconnects and used to end the call for both people.
- `livekit-token` only issues tokens for room names `call-|team-call-|voice-|meeting-<uuid>` after checking membership as the caller. Why: otherwise anyone signed in could join any call.
- Call tiles take name and picture from `profiles` by participant identity (the account id) via `useCallPeople`; the joined name is only a fallback. Why: tiles showed email prefixes and no pictures.
- Call rooms get their token via `takeCallToken` (prefetched while ringing or on button hover); tiles are sized by `callGrid`. Why: fast joins.
- Tests run with `bunx vitest run`; vitest is pinned to v3 because v4+ needs a newer Vite.

## Plans, limits and payments
- Plans, promo codes and the AI and storage counters are written only by edge functions with the service role; browsers have read access at most. Why: people could give themselves paid plans.
- Limit, promo and return-address rules live in `supabase/functions/_shared/rules.ts`, a pure file tested from `src/test/rules.test.ts`. Why: one tested source for the backend.
- Every edge function that calls an AI model runs `countAiUse` from `_shared/aiQuota.ts` right after sign-in is verified. Why: the weekly limit is enforced on the backend only.
- The one exception is `landing-demo-reply`, the public demo chat on the landing page: no sign-in, so personas live on the server and message, history and answer sizes are capped in its `demo.ts` (also imported by `AppPreview`, which falls back to canned replies). Why: strangers must be able to try it without it becoming an open AI endpoint.
- Edge functions verify the caller with `auth.getUser(token)`; never decode the token by hand. Why: an unverified token let anyone pose as a paying customer.
- Addresses handed to Stripe come from `appReturnUrl` (hash routes, published site as fallback). Why: plain paths land on the front page.
- `send-push-notification` only notifies people the caller passes `can_see_user` for. Why: it was an open phishing tool.

## Chat
- `chat-files` is a private bucket; messages keep the stored object address and the UI opens it through `useChatFileUrl`. Why: files in private chats were public by link.
- Chat and channel history load in pages of `MESSAGE_PAGE_SIZE`, newest first, with "Load older messages". Why: fixed caps hid messages.
- A finished chat call is one `messages` row written by the caller via `src/lib/callLog.ts`; team calls leave none. Why: one entry per call.
- Scheduled messages are delivered by a `pg_cron` job that a trigger arms on insert and that unschedules itself when nothing is waiting. Why: no polling cost while idle.

## Friend requests
- Pending requests are read with `my_friend_requests` and accepted with `accept_friend_request`; declining or cancelling deletes the row. Browsers cannot update `friendships` or insert anything but `pending`. Why: senders could accept their own request; strangers' profiles are unreadable.
- `useFriendRequests` (key `['friend-requests', userId]`) is shared by the bell and chat; `useFriendRequestsLive` is mounted once, in the bell. Why: one realtime channel and one arrival alert.
- Alerting a stranger about a request goes through `send-push-notification` with `kind: "friend_request"`, whose text is written on the server. Why: free text to strangers was a phishing tool.

## Push notifications
- To replace the web push key pair, delete both `vapid_*` rows in `app_config` and all `web_push_subscriptions`, then call `web-push-vapid` once; browsers renew themselves via `madeWithPushKey` in `src/lib/pushKey.ts`. Why: sign-ups are tied to the key they were made with.

## Build
- The service worker never caches backend responses. Why: stale and cross-account data.
- `startAppUpdates` is the only app service-worker registrar; it auto-updates published web/home-screen apps, never registers in development, previews, frames or native file shells, and supports `?sw=off`. Why: automatic updates without stale preview or cross-app workers.
- Windows auto-updates use the `windows` release channel and publish the installer, blockmap and `latest.yml` together. Why: Android releases share the repository and must not hide desktop updates.
- Build tools (Electron, Capacitor CLI, PWA plugin) stay in devDependencies, and all `@capacitor/*` packages stay on the same major. Why: scan noise and broken phone builds.

## Home
- Home reuses the existing chat, unread, team and meeting hooks; agenda selection is in `src/lib/dashboard.ts`, and team shortcuts use `/teams?team=<id>` resolved against the user's loaded teams. Why: actionable activity without duplicate feeds or a separate access path.

## Landing page
- The landing page's look comes from the `lp-*` classes in `src/index.css` and the `font-landing` family, used only there; in-page nav scrolls with `scrollIntoView`, never `#anchor` links. Why: the app uses hash routing, and the marketing typeface must not leak into the app.
- Home lists private chats only through `homeConversations` (current friends, not blocked either way) fed by `useHomeContacts`. Why: removed or blocked people must disappear from Home live.

## Layout
- Never put a blanket `transform` on `[data-state]` elements in `src/index.css`. Why: it pushed every dialog off-centre.
- Pages outside the app frame (auth, legal, reset, join, landing) are `absolute inset-0 overflow-y-auto`, not `min-h-screen`. Why: `html`, `body` and `#root` never scroll, so taller content was unreachable on short screens.
- The on-screen keyboard is tracked only by `useKeyboardVisibility` (started in `main.tsx`, rules in `src/lib/keyboard.ts`): it compares against the tallest height seen per orientation, never `window.innerHeight`, and sizes `#root` via `--app-height`. Why: on Android the window shrinks with the keyboard.
- The web manifest's `display` is `standalone`, never `fullscreen`. Why: full-screen Android apps are not resized for the keyboard.
- Keep `@capacitor/keyboard` with `resizeOnFullScreen: true`; its window events feed `useKeyboardVisibility`. Why: newer Android draws the keyboard over the app.

## Database rules
- A policy on table A that reads table B, whose own policy reads A, fails with "infinite recursion"; check ownership through a `SECURITY DEFINER` helper (`created_conversation`, `created_meeting`). Why: new chats had no members.
