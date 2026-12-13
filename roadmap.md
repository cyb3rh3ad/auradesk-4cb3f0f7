# Roadmap — audit fixes (approved plan 2026-12-10)

Done: money leaks, forgot password, account deletion, payment return, scheduled messages, meeting links,
notification sender, private chat files, older messages, chat list preview, team call ringing, PWA caching,
indexes and access rules, dead call systems, package updates, duplicate signup trigger, tests, push notification key replaced.

## Home page
- [x] Replace passive statistics and duplicate activity with searchable conversations, unread filtering, meeting joins, team shortcuts and refresh.
- [x] Verify Home search, unread filtering, refresh, conversation opening and team opening with signed-in activity on desktop and phone sizes; agenda selection tests pass (no upcoming meetings in this account to join).
- [x] Home conversations follow friends and blocks live.

## Landing page
- [x] Premium redesign with the same message, sections, prices and download options.

## Mobile layout
- [x] Center message alerts with safe-area spacing on phones and tablets.
- [x] Allow portrait and landscape in browser installs and native Android/iOS build configuration.

## Automatic updates
- [x] Home-screen and published browser apps update and refresh automatically without reinstalling.
- [x] Windows desktop releases include updater metadata, download in the background, and install on restart.

## Friend requests
- [x] Friend requests window in Chats (Received / Sent), requests in the bell with Accept and Decline, alert on arrival.
- [ ] Press Accept / Decline / Cancel end to end and confirm the live arrival alert — needs a second account; only the owner's real requests existed, so they were not pressed.

## Typing dots and call history
- [x] Typing dots appear as a bubble at the bottom of the chat; finished, missed and declined calls stay in the chat and in chat previews.
- [ ] Confirm with a real call between two accounts — checked here with imitated typing and call entries only.

## Call screen
- [x] Square call tiles that fill the window without scrolling; the connection is prepared while ringing and when pointing at the call button.
- [ ] See the tiles with two or more people and time a real answered call — needs a second account; checked here alone in a room with nobody rung.

## Keyboard
- [x] Bottom menu hides and the screen ends at the keyboard on phones and tablets; top bar steps aside when little height is left.
- [x] Home-screen app no longer installs in full-screen mode (Android could not lift the app above the keyboard there).
- [ ] Confirm on a real iPhone/iPad and Android device — simulated here by shrinking the screen while typing.
- [ ] Android/iPhone apps need a new build to get the keyboard plugin (`@capacitor/keyboard`); waits on the user rebuilding and installing.

## Files page
- [x] Uploads accept any file name (č/š/ž, #, emoji), show progress, can be cancelled; real names shown and kept on download; open, delete and the storage counter checked.
- [x] Chat and Files uploads send the original file untouched over the fastest route, several files at once, with speed and time left; a dropped connection on a big file continues instead of restarting; videos play inside the chat. Checked with a photo, a video and a 40 MB file with the connection cut on purpose (150 MB files timed separately).
- [x] Uploads keep running across screens and are saved before sending so a suspended/closed app or restarted device resumes them; recovered chat attachments deliver once. Checked at phone size by cutting the first connection and reloading both Files and Chat.
- [ ] Long uploads with a real phone screen off — a browser/WebView may be suspended by the OS; the durable queue resumes on reopen, but uninterrupted native background transfer needs a real-device native build and test.
- [ ] Downloading a file over 100 MB and uploading one of several GB — not tried here (largest test file was 150 MB).
- [x] Massive files travel as packed parts and are rejoined on download (chat and Files); no size limit for one file. Checked with a 300 MB file: stored as 106 MB, fetched back identical both ways, deleted cleanly.
- [x] Every file in a chat has a download button that saves the original to the device under its real name; the file stays in the chat. Checked with a photo, a video and a document (č/š/ž name) in the browser.
- [ ] Download buttons inside the installed Android/iPhone apps — not tried; only the browser was.
- [ ] A real file over 5 GB, and fetching a parts file on a phone (phones collect the whole file in memory before saving) — not tried here.
- [ ] A brand-new account sees the Welcome window and the notifications window stacked on top of each other — noticed during checks, not asked for.

## Photo and video viewer
- [x] Tapping a photo or video in a chat opens it large over the app (zoom for photos, playback for videos, download and close buttons) instead of a new browser tab. Checked at computer and phone size with a temporary test user.
- [ ] The viewer inside the installed phone apps and on a real phone — only the browser was used.

## Disappearing chats
- [x] Each chat has a timer (never, 24 hours, 3 days, 1 week) that anyone in it can change, and any message or file can be saved in chat so it stays. Old unsaved messages go too (the user's choice). Checked with a temporary test user in the browser, phone size included.
- [ ] Two real people in one chat: the other person seeing the timer change and a save — only one test account was used.
- [ ] Team channels (inside Teams) have no timer — not asked for.

## Help requests
- [x] "Connect & Help" starts a voice session with the person who asked and shows their screen once they share it; any call can now share a screen. Checked between two accounts in the preview.
- [x] A help request can go to everyone you know, one team, or chosen people; only those asked see it. Checked between two accounts.
- [x] Help sessions work from phones and tablets: they show the problem with the back camera (a phone browser cannot share its screen), and a helper on any device sees the screen or camera large, with pinch-zoom. Checked phone-to-tablet and computer-to-phone with imitated devices.
- [ ] Help session on a real phone and tablet — only imitated devices were used here.
- [x] Screen sharing from iPhones and iPads (iOS/iPadOS 27 or newer, browser and home-screen app): the share button shows wherever the browser offers screen capture. Checked with an imitated iPhone, not a real one.
- [ ] Screen sharing from Android phones and tablets — Android browsers do not offer it; the installed Android app needs a native screen-recording add-on, which cannot be built or tried in the editor. Waits on a way to build and test the APK on a real phone.
- [ ] People with the app closed get no alert for a help request (it shows only while the app is open) — not asked for yet.
- [ ] Controlling the other person's mouse and keyboard (AnyDesk-style) — a browser app cannot do this; it would need a separate desktop program.
- [ ] Screen sharing inside the Windows app (it shares the main screen without asking which one) — needs a desktop build to try.

## Open
- [ ] Desktop app `webSecurity: false` — waits on a desktop build to test with a call; not changed.
- [ ] Extra lockfiles (`package-lock.json`, `bun.lockb`) — platform-owned files, left in place; GitHub builds use npm.
- [ ] zod 3 → 4 (fixes one remaining advisory) — major version, needs its own pass over the forms.
- [ ] Password reset link from a real email, and deleting a real account — need a real inbox / throwaway account to confirm end to end.
