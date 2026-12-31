# The web app

Nuxt, Reka UI and Tailwind. Pages render in the browser, because that is where the data is unlocked.

- Look things up in Modern Web Guidance before you build something on a page. Leave out origin trials and what it marks as volatile.
- Target: Baseline 2025. No fallbacks and no polyfills.
- An unlocked entry lives in memory only. Nothing readable goes into the browser's storage, the address or a log.
- What a page shows, such as its number or the sorting, stands in the address after a `#`, which never reaches the server.
- Every control works with the keyboard and says what it is to a screen reader.
