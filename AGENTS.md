
## Team invite links
- Invite links are `<origin>/#/join/<code>` built only by `buildInviteLink` in `src/lib/invite.ts`. Why: hash routing, and desktop/phone builds have no shareable origin of their own.
- Joining by link goes through the `accept_team_invite` database function, never a direct insert into `team_members`. Why: the insert policy only allows owners and admins.
- A signed-out visitor's invite code is kept in localStorage and consumed by `PendingInviteHandler` after sign-in. Why: every sign-in path (email, Google, QR) lands in the protected area.

## Access rules
- Profiles, presence, village characters and furniture are readable only for yourself and people `can_see_user` allows (friends, shared team, shared conversation). Look up a stranger by exact username/email only through `find_user_by_handle`. Why: a blanket "signed in" rule exposed everyone's data to any sign-up.
- `qr_login_sessions` and `app_config` have no browser read access; the QR screen polls `claim_qr_login_session` with its own secret, and edge functions use the service role. Why: both hold login or signing secrets.
- Chat uploads must use the path `<conversation>/<user id>/<file>`. Why: the upload rule checks the second folder against the uploader.
