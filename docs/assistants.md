# AI assistants and chat

The connector is built in phase 2c and the chat in phase 5, so nothing on this page is needed before.

## What people can do

AI is optional, and off until someone turns it on. An official connector lets an assistant such as Claude do most of what the app does. It uses [MCP](https://modelcontextprotocol.io/specification/2026-07-28/changelog), the open standard for connecting assistants to apps. The same tools also work in a chat inside Itabi.

- **Ask:** “What is free to spend, and why?”, “How much went to coffee since payday?” or “Does a ₱60,000 laptop fit in March?” Itabi does the sums, and the assistant explains them.
- **Change:** add entries from a message, a receipt or a card statement, correct or remove them, mark bills paid, and edit budgets, repeating items, categories and accounts. A change counts at once, as if it were typed in the app.
- **Undo:** each change carries the assistant’s name. Home shows what is new, and a list keeps all of it, grouped by request. Every change has its own undo, which puts back what was there before. Where the person has changed the same thing since, Itabi asks first.
- **Connect:** from Claude or ChatGPT. Their app opens a page that asks for a code. Only Itabi itself gives that code, once the person has chosen there what the assistant may do: read only, or read and change. It works once, for five minutes, and the page names the book that it opens. Nobody should pass the code on, or type it behind a link that somebody sent. No password is typed. The assistant can be removed at any time.
- **Limits:** after 200 entries read, or 20 added or changed, within an hour, Itabi asks before the assistant goes on.
- **Left out:** the password, keys, devices, other assistants, a full export, and deleting the account. Itabi never moves money, so an assistant cannot either.

### Chat and dictation inside Itabi

Inside Itabi, people chat without opening another app, with a model they pick. The app sends the question to that model, and the tools run on the phone or in the browser.

- **Say or type it:** one line on the Add screen, such as “250 lunch at the pier from e-wallet”, fills in the form, and one tap saves it. The keyboard’s microphone turns speech into text, and iOS may send that speech to Apple. The first version uses no AI. It looks for an amount, a date and the person’s own accounts, places and categories, so it also works offline. When it is not sure, such as with two numbers or a name that is no account, it asks before anything is saved. “250 lunch and 60 jeepney” can become two entries.
- **Chat:** it can ask and change whatever the connector can. A new entry that the person has just typed counts at once, with an undo beside it. Everything else waits for a yes.
- **Switch models** at any time. In the middle of a chat, the app first asks whether to send the chat so far along, to Apple’s cloud too.
- **Cost:** people bring their own model, so Itabi never pays for one.

| Model                                 | What it takes                                                                                                                                                                                                                                                            | What its company keeps                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Apple’s                               | An iPhone 15 Pro or later. Free on the phone, and [in Apple’s cloud](https://developer.apple.com/private-cloud-compute) up to a daily limit, while Itabi has under two million downloads. [Its languages](https://www.macobserver.com/?p=467868) do not include Filipino | [Nothing](https://developer.apple.com/foundation-models-framework/)                                                        |
| ChatGPT                               | A sign-in with a [Plus or Pro plan](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites), which then pays. Switched off before Itabi sells anything, unless OpenAI agrees in writing                                            | OpenAI does not say for this route                                                                                         |
| Claude                                | An API key, paid per question. [Claude’s plans do not work](https://code.claude.com/docs/en/legal-and-compliance) in other apps, though Max includes [$100 of API use a month](https://support.claude.com/en/articles/17154008), which has to be claimed first           | Requests, [for up to 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) |
| Any other that speaks OpenAI’s format | An address, a key and a model name. Many services work this way, and so do programs that run a model on one’s own computer                                                                                                                                               | Up to whoever runs it. With one’s own computer, nothing leaves home as long as the phone is there too                      |

### What is kept, and where

Chats are one-offs. A chat lives in the memory of the phone or the browser tab. It is gone once it is closed, or once iOS ends the app in the background.

| Where the chat happens | Itabi’s server                                   | Phone or browser             | AI company                                                             |
| ---------------------- | ------------------------------------------------ | ---------------------------- | ---------------------------------------------------------------------- |
| Inside Itabi           | Nothing                                          | The chat, until it is closed | The questions and the records used to answer them, under its own rules |
| In Claude or ChatGPT   | Nothing. Requests pass through and are forgotten | Nothing                      | The whole chat, in the person’s account there                          |

- **What stays** is what a chat changed: ordinary entries, locked like all others and marked with the model’s name.
- **Keys and sign-ins** for these services stay on the device that uses them, and never reach Itabi’s server.
- **Asking first:** before the first message to a company, the app says what will be sent and to whom, and asks. [Apple requires it](https://developer.apple.com/app-store/review/guidelines/).
- **The price:** there is no chat history, and a chat cannot continue on another device.

### What the connector means for privacy

The server cannot work with entries it cannot read, so a connected assistant is the one exception to the encryption. It applies only to people who connect one. A chat inside Itabi needs no exception, because the phone or the browser already has the key.

- **While it answers:** the connector on the server gets the key with the request, unlocks the entries, and forgets both afterwards.
- **In between:** what opens the entries rests in two halves, one with the assistant’s company and one in the connector’s settings. A stolen copy of the server’s data opens nothing.
- **What is left to trust:** whoever controls the server could change it to keep a key as it passes, and then read along. Itabi says so before anyone connects. On one’s own server, that is oneself. Writing in the phone’s name stays impossible, because every entry is signed.
- **What leaves:** everything the assistant asks for goes to the company behind it.

| Where the connector runs | How an assistant finds it                                                                                                                                                                                                        | Phase            |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| One’s own server         | Added by its address, in Claude as a [custom connector](https://claude.com/docs/connectors/building/authentication) and in ChatGPT through its [developer mode](https://developers.openai.com/api/docs/guides/developer-mode.md) | 2c               |
| The hosted server        | Listed in [Claude’s](https://claude.com/docs/connectors/building/submission.md) and [ChatGPT’s](https://developers.openai.com/plugins/deploy/submission.md) directories, after the outside security review and the App Store     | 6                |
| One’s own computer       | The same tools, for people who want the server to read nothing. [Bitwarden’s own](https://github.com/bitwarden/mcp-server) works this way. Claude’s directory takes one only as part of a plugin, not as a connector             | Later, if wanted |

## How it is built

An assistant asks the connector, a part of the server that stays off until someone switches it on. The server cannot read the entries, so the key comes with each request. A chat inside Itabi needs none of this, and has its own part at the end.

Who has the key, and who sees what:

| Who                                | What it does                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Itabi, when someone says yes       | In the app, seals the book’s key so that only the connector can open it, and adds it to the assistant’s permission                          |
| Claude or another assistant        | Sends its permission with each request. The key inside is sealed, so neither it nor its company can open it                                 |
| The connector, on the server       | Opens the key with its own, unlocks the entries, does what was asked, and then forgets both. Nothing else on the server can unlock an entry |
| The list of entries, on the server | Locked, one list for each book. Nothing stored here can open them                                                                           |
| Itabi on the phone                 | Has the key as well and reads the same list. Shows what an assistant changed, and can take it back                                          |

Opening an entry takes three parts: the locked entry from the server’s list, the sealed key sent by the assistant, and the connector’s own key.

The connector is a third app on the same packages, without screens. Each of its tools is a view or an action that the other two apps already have, so its numbers are theirs. It runs in a container of its own.

### Why on the server

The other way is a connector on each person’s own computer, with a server that never reads anything. The server is the one chosen, because it works everywhere and leaves no whole key in one place.

|                                          | On the server                                                                                                              | On each person’s computer                                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Works from                               | The phone, the web and any computer                                                                                        | Only while that computer is on, with the assistant’s app open                            |
| To set up                                | Choose in the app what it may do, and type a code once                                                                     | Install a program on each computer and keep it up to date                                |
| Official listing                         | Claude and ChatGPT                                                                                                         | Claude only inside a plugin, ChatGPT only by a separate route for desktop plugins        |
| Where the key rests                      | In two halves, far apart: the sealed key with the assistant’s company, and what opens the seal in the connector’s settings | On the computer, for as long as it is connected                                          |
| Someone copies the server’s data         | Nothing readable                                                                                                           | Nothing readable                                                                         |
| Someone takes over the server            | They can read the book of anyone whose assistant asks in that time, and write in it only as that assistant                 | Nothing readable                                                                         |
| A harmful program gets onto the computer | The connector adds nothing to find there                                                                                   | It can start the connector and ask for everything, unless each start needs a fingerprint |
| To fix a fault                           | One server                                                                                                                 | Every computer                                                                           |
| The promise                              | “The server cannot read your data” needs an exception                                                                      | It holds for everyone                                                                    |

On one’s own server, the person in control is oneself, so the main weakness mostly falls away. It stays for the hosted server. People there can leave assistants off or host Itabi themselves, and the version on one’s own computer can follow if they ask for it.

### What it may do

- **Read:** free to spend and what it is made of, accounts, entries, what is coming, reports, and trying a purchase. An answer gives totals first and at most 50 entries at a time. A longer list can be read on.
- **Change:** add, correct, remove and put back entries, mark bills paid, enter final amounts, count a balance, and edit budgets, repeating items, categories and accounts.
- **Never:** passwords, keys, devices, other assistants, a card’s last four digits, an export of everything at once, or deleting the account. A part at a time, all that was logged can still leave, and Itabi says so before anyone connects.
- **Limits:** one hour of an assistant, or one question in the chat, may read 200 entries, and add or change 20. Past that, Itabi asks the person first.
- **Itabi asks back.** An entry that fits a bill that is due, or money moved to a card, is answered with a question: “Is this the Internet bill?” The form, the typed line and the chat ask the same.
- **Nothing is assumed.** Every amount names its currency, and every entry and answer names its day. A correction names the amount it replaces, and is refused if the entry says something else by then. It also keeps the kind of entry, so a corrected salary stays income.
- **Repeats:** the same contents within ten minutes are not added again. The answer says so, and how to add them anyway if there really were two. A request’s number that comes back with other contents is refused.
- **How tools are made:** each does one job, and [reading and changing stay apart](https://claude.com/docs/connectors/building/review-criteria.md). Each is marked as one or the other, so that the assistant knows when to ask first. A correction or a removal is marked as destructive, even though it can be undone.

### How access works

1. The assistant opens a page on the server. It shows who is asking, by web address, and waits for a code. It never asks for a password.
2. In Itabi, on the iPhone or in the web app, the person picks the assistant and what it may do: read only, or read and change. Face ID or the master password confirms it.
3. The app seals the book’s key so that only the connector can open it. A number for this connection, the person, the assistant, an end date and a signing key for the assistant are sealed in with it. Then it shows a code of eight letters and digits, which works once, for five minutes, and only for that assistant.
4. The person types the code on the page. Before it connects anything, the page names the book that the code opens. Five wrong codes close it. A stranger who sends someone a link of his own gets in if the code is typed there, unless his assistant refuses answers from another browser. Phase 2c tries that first, with Claude and ChatGPT. An assistant that does not refuse gets one more step: its first answer is only a number, and nothing else follows until that number is typed in Itabi, on a screen that warns about numbers somebody sent. The server hands the sealed key on and writes none of it down.
5. The assistant sends it with every request. The connector opens it, fetches the locked entries, does the work and forgets both.
6. A permission lasts an hour and is then renewed, for six months at most. After that, it takes a new code.

- **Who may ask:** no program can register itself. The server accepts only the web addresses in its settings, at first those of Claude and ChatGPT, and names a company only for an address on that list.
- **What ends it:** removing the assistant, a new password, new keys, deleting the account, or putting the server back from a backup. The renewals end too, and so does everything it sends afterwards, because each end writes a last role. A phone that finds the server’s list shorter than the one it knows ends all permissions as well, because an old copy of the machine would bring them back. Removing an assistant also offers new keys, because the old one still opens the book.
- **Reading only is held in two places.** The server refuses changes from that assistant, and every device checks its role before counting what it wrote. The signatures make this hold even if the server is taken over.
- **Whose books:** the server answers only for books of the person who is signed in.
- **“Today”** is the day in the time zone where the person last used Itabi.
- **The sign-in kit never sees the key.** A few lines in front of it take the sealed key off and put it back, because the kit stores some of its own answers for a while.
- **The connector’s container** can reach only the Itabi server, and nothing can be written to its disk. Snapshots of the machine leave out its memory. The app shows when each assistant was last used, so an unexpected one stands out.

### What can go wrong

| What happens                                                                     | What limits it                                                                                                                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The assistant misunderstands, or adds something twice                            | Every change is on a list that stays, grouped by request, each with its own undo. Undo puts back what was there before, and asks where the person has changed it since                                                                                                                                                    |
| A web page or an email in the same chat gives it orders                          | It can only do what its tools allow, so no money moves and every change can be undone. After 200 entries read, or 20 added or changed, Itabi asks. What it has already read can still be passed on, and Itabi cannot stop that                                                                                            |
| A stranger’s program calls itself Claude                                         | Its web address is not on the list, so it is turned away                                                                                                                                                                                                                                                                  |
| A stranger connects his own Claude and sends someone the link                    | The page waits for a code that only the person’s own Itabi shows. What is left is someone who is talked into reading the code out, or typing it behind the stranger’s link. Both screens warn about that, and an assistant that checks the browser stops the second                                                       |
| Someone types a stranger’s code on their own page, and would write into his book | The page names the book that the code opens, before anything is connected                                                                                                                                                                                                                                                 |
| Someone copies the server’s data                                                 | They get locked entries, and nothing that opens them                                                                                                                                                                                                                                                                      |
| Someone takes over the server                                                    | They could keep keys as they pass by, and then read the books of people with an assistant connected. What they write counts only as that assistant’s, within its role. They could also change the pages that the server sends, and so catch the master password of anyone who types it there. All other books stay locked |
| A permission leaks from the assistant’s company                                  | It works only through the connector, and removing the assistant ends it                                                                                                                                                                                                                                                   |

### Tried out

A trial ran the whole path on made-up data, with the sign-in kit and MCP’s own client standing in for Claude. It connected, asked, added, corrected, renewed its permission, was undone and was removed. The assistant’s numbers matched the phone’s at every step, and a search of the server’s disk and log found no key and nothing readable. With 20,000 transactions, unlocking took about half a second per request, so nothing has to be kept between requests.

A reviewer then found three ways around it: a permission that outlived its removal, an entry in the phone’s name, and a second request swallowed because it carried the first one’s number. The number of each connection, the signatures and the rule for repeats close them, and each was tried. In a second check, the reviewer passed a stranger’s request on to someone else, who said yes to it. The code stops that, as long as nobody types it there. In a third check the link came with a request to type the code as well, and the stranger’s assistant got in. Only an assistant that checks the browser prevents it, so phase 2c tries Claude and ChatGPT for that first. The limits and the questions back have not been tried yet either.

Checking the signatures of 40,000 entries took 3.8 seconds on a cloud machine. A phone does that once, when it first fetches everything. A browser would do it every time it opens, so phase 0 measures it there. If 20,000 transactions take more than five seconds, the browser keeps a locked note of what it has already checked. The connector skips the check, because whoever could forge an entry there already controls the connector.

### Turning it on

| Server setting | required                       | Default                          | What it does                                                                                                                                 |
| -------------- | ------------------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| MCP_ENABLED    | false                          | false                            | Turns the connector on                                                                                                                       |
| MCP_KEY        | true, once the connector is on | none                             | Opens the sealed keys. It lives only in the connector’s settings, never in the database or a backup. Changing it disconnects every assistant |
| MCP_CLIENTS    | false                          | Claude’s and ChatGPT’s addresses | The web addresses of the assistants that may ask                                                                                             |

On one’s own server, the connector is then added by its address, in Claude as a [custom connector](https://claude.com/docs/connectors/building/authentication) and in ChatGPT through its [developer mode](https://developers.openai.com/api/docs/guides/developer-mode.md). Both publish the addresses that their requests come from, so the firewall can let in those alone. [ChatGPT’s list](https://developers.openai.com/api/docs/guides/ip-addresses.md) can change, so the firewall has to fetch it regularly.

OpenAI’s pages disagree on personal plans. The [developer mode page](https://developers.openai.com/api/docs/guides/developer-mode.md) says that Plus and Pro can read and change, while the [help page](https://help.openai.com/en/articles/12584461) names business plans only. Phase 2c tries it with a personal plan.

### Official listings

In phase 6, once Itabi is in the App Store, the hosted server’s connector goes to both directories. The phase does not wait for them, because the connector can also be added by its address. It is the same connector, and both sign in through OAuth.

|                | Claude’s directory                                                            | ChatGPT’s directory                                                                                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Listed as      | [A connector](https://claude.com/docs/connectors/building/submission.md)      | [A plugin](https://developers.openai.com/plugins/deploy/submission.md) that holds the connector                                                                                                                                           |
| Who can submit | Anyone on a paid plan                                                         | A person or business whose identity OpenAI has verified                                                                                                                                                                                   |
| To hand in     | Instructions, a privacy policy, a support contact, an icon and a test account | A privacy policy, a logo, a test account, eight test cases, a demo video, release notes and a list of countries                                                                                                                           |
| Test account   | Filled with entries                                                           | [Filled with entries](https://developers.openai.com/plugins/deploy/app-review.md), with no second step at sign-in. The code is such a step, so the reviewer would get it from the web app, and OpenAI is asked first whether that will do |
| Not allowed    | Moving money                                                                  | [Moving money, handling card numbers, and selling or promoting a subscription](https://developers.openai.com/plugins/plugin-guidelines.md)                                                                                                |

Itabi moves no money and never hands out card digits.

### Chat inside the apps

The phone or the browser already has the key, so a chat inside Itabi leaves the server out. The app itself talks to the model, runs the tools and shows the answer.

What runs where, and what is kept:

| Where                                | What                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Itabi on the phone or in the browser | Has the key, so it does everything itself                                                               |
| The chat                             | Kept in memory only, and gone once it is closed. Never saved or synced                                  |
| The tools                            | The same ones the connector has. They run here, on the unlocked entries, and give the app’s own numbers |
| Keys and sign-ins for AI services    | Stay on this device. Never synced, and never sent to the server                                         |
| The model the person picked          | Gets the question and what the tools found. Gives an answer, or a tool to run                           |
| Itabi server                         | Holds the locked entries and no key. It relays nothing, and never sees or stores a chat                 |

- The app sends the question and the list of tools straight to the model the person picked.
- The model asks for a tool, such as free to spend. The app runs it and sends back the result, with at most 50 entries.
- The model writes its answer. Amounts on screen are drawn from the tool’s result, not from the model’s words.
- What the model wants to change waits for a yes in the app. The one exception is a new entry that the person has just typed. Entries are written by the phone or the browser itself, and name the model as their source.
- Closing the chat throws it away. It never goes into storage, logs, crash reports or backups. Itabi also covers the screen before it goes to the background, because iOS keeps a picture of it. If iOS has ended a chat in the meantime, the page says so.

| Model           | How the app reaches it                                                                                                               | What to watch                                                                                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple’s         | [Callstack’s package](https://www.npmjs.com/package/@react-native-ai/apple) for Expo                                                 | The model on the phone has little room, so it gets fewer tools and shorter lists. The one in Apple’s cloud needs iOS 27 and [an approval](https://developer.apple.com/private-cloud-compute) |
| ChatGPT         | [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source/sign-in), then OpenAI’s API on the person’s plan | [Limits of its own](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations): nothing stored, tools in a named group, no system messages                            |
| Claude          | Anthropic’s API with the person’s key                                                                                                | From a web page, each request has to say that a browser sent it                                                                                                                              |
| OpenAI’s format | An address, a key and a model name                                                                                                   | https only, except for a private address. For that one, each chat first asks whether the phone is at home. Some models use tools badly, so adding one first runs a short test                |

- **Keys and sign-ins** are in the phone’s keychain, for that phone only. In a browser they are locked with the user key. They never sync.
- **Nothing is relayed.** Some services refuse calls from web pages. Those work only on the phone, because passing them through the server would show it the chat.
- **Asking first:** the app asks before a chat reaches a company, Apple’s cloud included. It asks again when someone switches models in the middle, or goes back to a company that has seen only part of the chat.
- **No detours:** the chat never follows a redirect, so it cannot end up with anyone else.
- **Every way in can close by itself.** If Apple refuses a version because of the chat, or OpenAI ends its plan for other apps, a switch takes that part out and the rest stays.

| What happens                                        | What limits it                                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A note inside an entry gives the model orders       | It has only the tools, may read 200 entries for one question, and every change it thinks up waits for a yes                                                         |
| The model states a wrong amount                     | The amount on screen comes from the tool’s result                                                                                                                   |
| The model looks up the wrong thing                  | The card says first what it is about, such as “All of Food”, with the same weight as the amount                                                                     |
| A key is added for a wrong address                  | The app shows the address before the first message, and sends a key only to the address it was added for                                                            |
| A phone with AI keys on it is lost                  | Locking it out cannot reach those keys, and no other device knows of them. The page therefore says to withdraw any key or sign-in that was on it, at the AI company |
| The model’s company is down, or the plan is used up | The chat says so. Nothing else in Itabi depends on it                                                                                                               |

**Tried out:** a trial ran one chat on made-up data against stand-ins for three kinds of service: OpenAI’s format, Claude’s, and the ChatGPT route with the limits OpenAI lists. The answers carried the phone’s own numbers, and switching models kept the thread. A model that obeyed an order hidden in an entry asked to remove 43 entries and removed none. The server received two locked entries and nothing else, and the trial had no right to write to disk. Real models, and Apple’s on a phone, are still to be tried.
