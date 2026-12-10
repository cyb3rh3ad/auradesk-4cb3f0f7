
## Team invite links
- Invite links are `<origin>/#/join/<code>` built only by `buildInviteLink` in `src/lib/invite.ts`. Why: hash routing, and desktop/phone builds have no shareable origin of their own.
- Joining by link goes through the `accept_team_invite` database function, never a direct insert into `team_members`. Why: the insert policy only allows owners and admins.
- A signed-out visitor's invite code is kept in localStorage and consumed by `PendingInviteHandler` after sign-in. Why: every sign-in path (email, Google, QR) lands in the protected area.

## Access rules
- Profiles and presence are readable only for yourself and people `can_see_user` allows (friends, shared team, shared conversation). Look up a stranger by exact username/email only through `find_user_by_handle`. Why: a blanket "signed in" rule exposed everyone's data to any sign-up.
- `qr_login_sessions` and `app_config` have no browser read access; the QR screen polls `claim_qr_login_session` with its own secret, and edge functions use the service role. Why: both hold login or signing secrets.
- Chat uploads must use the path `<conversation>/<user id>/<file>`. Why: the upload rule checks the second folder against the uploader.

## Calls
- Every call (chat, team, voice channel, meeting) renders `HybridCallRoom` → `LiveKitCallRoom`; never add another media stack. Why: the old peer-to-peer and Daily paths were the source of failed calls.
- Ringing uses one realtime channel per person (`callUserTopic`) with signals sent by `httpSend`; rules and timings live in `src/lib/callSignals.ts`. Why: per-conversation channels missed new conversations and device-clock checks dropped invitations.
- The call room must stay mounted while a call is active (hide it, don't unmount), and only a hang-up ends a call; a dropped connection rejoins. Why: unmounting disconnects and used to end the call for both people.
- `livekit-token` only issues tokens for room names `call-|team-call-|voice-|meeting-<uuid>` after checking membership as the caller. Why: otherwise anyone signed in could join any call.
- Tests run with `bunx vitest run`; vitest is pinned to v3 because v4+ needs a newer Vite.
