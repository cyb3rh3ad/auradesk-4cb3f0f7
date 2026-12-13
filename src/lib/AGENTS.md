# src/lib

- Files page names go through `storedFileName`/`displayFileName` in `fileNames.ts`. Why: storage rejects č, # and emoji in a file address.
- A tapped notification's screen comes only from `notificationPath` in `notificationRoutes.ts`; the service worker and the phone handler pass the data on and never build addresses. Why: the two used to open different screens.
- Plan wording comes from `plans.ts` (AI numbers from the backend's `rules.ts`); storage allowances come from the database's `plan_storage_bytes` via `hooks/useStorage.ts`. Why: screens promised more than the backend allowed.
- A help request is accepted only through the `accept_help_request` database function, then runs as a normal call started by `startHelpCall` (key `help:<request id>`); who shares the screen comes from `helpScreenRole` in `callSignals.ts`. Why: the old accept wrote a code nobody used and was blocked by the access rules.
