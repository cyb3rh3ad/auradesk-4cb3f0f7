# Roadmap — audit fixes (approved plan 2026-12-10)

Done: money leaks, forgot password, account deletion, payment return, scheduled messages, meeting links,
notification sender, private chat files, older messages, chat list preview, team call ringing, PWA caching,
indexes and access rules, dead call systems, package updates, duplicate signup trigger, tests.

## Open
- [ ] Desktop app `webSecurity: false` — waits on a desktop build to test with a call; not changed.
- [ ] Extra lockfiles (`package-lock.json`, `bun.lockb`) — platform-owned files, left in place; GitHub builds use npm.
- [ ] zod 3 → 4 (fixes one remaining advisory) — major version, needs its own pass over the forms.
- [ ] Password reset link from a real email, and deleting a real account — need a real inbox / throwaway account to confirm end to end.
- [ ] Push notification key rotation after the earlier exposure — owner's call (everyone must re-allow notifications).
