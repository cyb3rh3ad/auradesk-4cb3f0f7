
## Team invite links
- Invite links are `<origin>/#/join/<code>` built only by `buildInviteLink` in `src/lib/invite.ts`. Why: hash routing, and desktop/phone builds have no shareable origin of their own.
- Joining by link goes through the `accept_team_invite` database function, never a direct insert into `team_members`. Why: the insert policy only allows owners and admins.
- A signed-out visitor's invite code is kept in localStorage and consumed by `PendingInviteHandler` after sign-in. Why: every sign-in path (email, Google, QR) lands in the protected area.
