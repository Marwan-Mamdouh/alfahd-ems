# Ticket assignment is suggest-then-confirm, never auto-assign

Both the morning batch and the intraday flow (tickets created during work hours, routed to the nearest eligible technician by live location) only create assignment suggestions. A technician is assigned and notified only after CS confirms. We chose this because SoW §6 excludes fully automated routing and `PLAN.md` M3b rejects auto-confirm, and because a wrong automatic dispatch notifies a technician and is hard to undo in the field.

## Considered Options

- **Auto-assign intraday tickets directly to the nearest technician.** Faster for CS, but it is automated routing and needs written client sign-off. Not chosen.
- **Auto-assign `URGENT` tickets only.** Rejected for the same reason; it can be revisited by a new ADR once the client signs off.

## Consequences

- Intraday suggestions depend on live technician pings (M3c), so they ship after ping ingestion behind a feature flag.
- Suggestions never expire by timeout. A manual assignment or a cancellation supersedes the open suggestion.
- Note on SoW §6: The binding SoW file is external to this repository (`PLAN.md` §3 M3b records that SoW §6 excludes fully automated routing). Both morning proximity clustering and bulk mid-day technician redistribution operate strictly as suggest-then-confirm flows so all automated proposals remain compliant with SoW §6.
