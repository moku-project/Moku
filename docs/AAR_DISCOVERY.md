# Optional AAR anime discovery

On Browse, expand **Anime discovery with AAR**. It appears for the All and Anime content filters, outside an individual source view. Enter your own API key from https://aarecords.tech/dashboard. Registration at https://aarecords.tech/signup includes a free tier with daily quotas; check https://aarecords.tech/pricing for current limits.

Search by story, themes, or mood, or choose Recommendations and submit one to five titles or AniList/MAL IDs separated by commas. For example: `Steins;Gate, al:1`. Use an ID if a title contains commas or is ambiguous. Similar uses the selected result's canonical AAR ID and suppresses the seed franchise.

AAR returns SFW anime discovery metadata. Search sources deliberately submits the result title through Moku's existing keyword search, where your source, language, and content filters apply. This is an availability search, not an exact source-ID match. AAR availability and local source availability may differ. Nothing is added to your library, played, or downloaded automatically. This initial panel covers anime, not manga or novels.

Only the submitted description or explicit seeds go to https://api.aarecords.tech. Your library, history, and tracker credentials are not uploaded. The key stays in page memory and is cleared by Forget key or leaving Browse. It is not included in settings, backups, URLs, or logs. AAR is an external service operated by the contributor. See https://aarecords.tech/privacy.

Requests have a 30-second timeout, reject redirects, and do not retry automatically. Sequential requests wait 1.05 seconds after completion to respect the free tier. Closing the panel cancels pending work; an upstream request already accepted may still count against your quota. Unmapped or malformed results are omitted.

Tests: `pnpm check`, `pnpm check:i18n`, `pnpm test`, and `pnpm build:static`. Native Tauri packaging and a complete Tsunagu/source deployment require separate testing.
