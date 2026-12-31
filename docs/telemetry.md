# Telemetry

Built in phase 2d. Itabi reports how it is used and what breaks, never what a person typed, and only after they say yes.

| Question                     | What is sent                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Is the number true?          | How far off a balance was when someone checked it, as a range                                  |
| Is logging fast?             | Time from opening the app to saved, as a range; typed or repeated; offline or not              |
| What feels clunky?           | A form left without saving; an entry undone or corrected within five minutes, and which part   |
| Which features are used?     | The feature’s name, once a day                                                                 |
| Do people stay?              | One daily sign of life, and the time since the last entry as a range                           |
| Is syncing healthy?          | A result code; entries waiting and days offline, as ranges; whether lists had to be compared   |
| Are the totals right?        | A weekly self-check that rebuilds them: passed or failed, and where                            |
| Is the app quick?            | Start-up and rebuild time, as ranges                                                           |
| What breaks?                 | An error code, the place in the code, and the app and iOS versions                             |
| How do AI assistants use it? | The tool’s name, whether it worked, an error code, the time it took, and which assistant asked |

- **Where it goes:** PostHog’s online service in the EU, for both usage and crash reports. Its free plan covers 1 million events and 100,000 crash reports a month, keeps them for a year and needs no card.
- **The way there:** the apps carry no code from PostHog, only a small sender of our own that talks to their Itabi server. The server drops every event and every field that is not on the public list, puts the rest in the service’s own format and passes it on. The service never sees an IP address, and the server can switch to another one without an app update.
- **Calls of AI assistants:** PostHog has [a page for them](https://posthog.com/docs/mcp-analytics), still in beta. It shows which tools are called, what fails, how long it takes, and which assistant asked. PostHog’s own kit would send each question and answer along, so Itabi [sends the event itself](https://posthog.com/docs/mcp-analytics/installation/other-languages) and leaves both out. One part of the page then stays empty: what people were trying to do.
- **The way of those calls:** the connector hands them to the server, so it still reaches nothing else. They are sent only if the device that connected the assistant has said yes to usage reports. Each connection gets a new random number every day. The server never writes down whose it is, and nothing links it to the phone’s.
- **Self-hosters choose:** three settings on their server, listed below. Without a key, the app never asks and nothing is collected.
- **Consent:** the app asks once, after the tenth entry, with one switch for crash reports and one for usage, both off. Apple requires consent even for anonymous usage data, and an easy way to take it back. Settings shows both switches, what was sent lately and where it goes.
- **Never sent:** amounts, balances, names, notes, categories, places, search words, chats, the email address, the account, screenshots or recordings. The text of an error message is cut as well, because it can contain something typed.
- **Who sent it:** a random number, made when the person says yes and deleted when they say no. Reports wait on the phone and go out once a day, at a random time and without signing in, so the server cannot match them to an account by the clock. It also drops the internet address before anything is written down.
- **Crashes outside our own code,** such as in SQLite, come from Apple’s reports in Xcode, for people who share those with developers.

| Server setting     | required | Default                         | What it does                                              |
| ------------------ | -------- | ------------------------------- | --------------------------------------------------------- |
| TELEMETRY_PROVIDER | false    | posthog                         | posthog, mixpanel or none                                 |
| TELEMETRY_KEY      | false    | empty                           | The project key at that service. Empty means no telemetry |
| TELEMETRY_HOST     | false    | the service’s address in the EU | Another region, or a PostHog that the server’s owner runs |

| Also looked at                         | First release | Why not                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mixpanel                               | 2009          | Answers the same questions about usage, with a more polished way to build funnels. By [PostHog’s comparison](https://posthog.com/compare/posthog-vs-mixpanel), it has no crash reports and no version to run yourself. Running both would send everything twice, so it is a setting instead |
| Sentry                                 | 2012          | The best for crashes, but it does not report usage. Its free plan has one user, 5,000 errors a month and 30 days of history                                                                                                                                                                 |
| TelemetryDeck                          | 2020          | Made for apps and careful with privacy, but its site mentions neither crash reports nor a version to run yourself                                                                                                                                                                           |
| Umami Cloud                            | 2020          | Free, and can be self-hosted, but it has no crash reports and keeps data for 6 months on the free plan                                                                                                                                                                                      |
| GlitchTip and Umami on the home server | 2020          | No outside company, but two more services to look after                                                                                                                                                                                                                                     |
