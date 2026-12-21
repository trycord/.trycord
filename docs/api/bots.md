# Bots

A bot in Trycord is an **application**: something a community administrator
creates, with a token that is shown once and stored hashed. The application
is a first-class identity of its own - it has a bot account, it belongs to
the community it was made in, and it is marked as a bot everywhere it
appears. It is not the developer who made it, and it cannot be used as them.

This page says how to make one, what it may do, and how to talk to it. The
[API reference](reference.md) has the routes; the [SDK](sdk.md) has a client
for them.

## What a bot is not

- It is not an account with a badge. Its messages are written by its own
  account, and the account is marked as a bot in every surface that shows
  an author: a message, a member list, a conversation list, a profile.
- It is not the developer. An application posts with the rights the
  community gave it, and the developer cannot speak as it with their own
  session.
- It is not a person. It has no password, so there is nothing to sign in
  with and nothing to guess.

## Making one

An application is made inside a community, by somebody who can manage that
community:

```
POST /api/v1/communities/{communityId}/applications
Authorization: Bearer {a person with communities:write and bots:write}

{ "name": "helper", "scopes": ["communities:read", "members:read", "channels:read", "roles:read", "messages:read", "messages:write"] }
```

The answer carries the application, its token and its credential. **The
token is shown once.** It is stored hashed, and it is not in any answer
after that - not the application, not the credential, not the health report.
If it is lost, rotate it:

```
POST /api/v1/communities/{communityId}/applications/{applicationId}/rotate-token
```

Rotating ends the old token at once.

## Installing in another community

In **Developer Console → Applications**, select the source community and open
**Bot installs** on an application you own. Choose the requested scopes and
link expiry, then copy the URL when shown. It is an invitation, not a bot
credential, and it only works on that Trycord instance.

To restrict an invite to a single destination, enter its **Community ID** in the App Portal, or supply `targetServerId` when creating the invite with `POST /api/bot-installs/applications/:appId/invites`. Leave it blank or omit the property for a link usable by any eligible community manager. Ask the destination manager for the ID; entering it does not look up or reveal their private community. The manager still reviews the app and scopes, sees the fixed destination without a picker, and explicitly approves it. A link cannot be used for a different community or as a bot credential.

A manager of the destination community signs in to review the permissions
and explicitly approves the install. The owner can then issue a separate
scoped token under **Installed communities**. It works only in the approved
community, and the bot's channel permissions still apply. The install flow
supports the versioned HTTP API, not the bot gateway or slash commands.

Revoking the invitation stops future approvals. To stop an existing bot,
remove its installation. The application owner and managers of the
destination community can remove an installation without affecting other
communities.

## The scopes are the permissions

A credential carries scopes, and a route checks them. The scope a route
asks for is the scope that says what the route does:

| Scope | What it allows |
|---|---|
| `communities:read` | read a community |
| `members:read` | list the members of a community |
| `channels:read` | read channel names, topics and types |
| `roles:read` | read role names, colors and permissions |
| `communities:write` | change the community's developer configuration |
| `bots:read` | list the applications, read one, read its health |
| `bots:write` | create an application, give it scopes, rotate and revoke it |
| `commands:read` | list the commands an application answers |
| `commands:write` | declare, change and remove those commands |
| `messages:read` | read the recent messages of a channel |
| `messages:write` | post a message in a channel |
| `webhooks:manage` | manage the community's webhooks |

A credential may only be created with scopes that are a subset of its own,
so a key can never widen itself.

The scopes are not the whole of the permission. A bot that may post must be a
community member and have `SEND_MESSAGES` in that channel. The server checks
the bot's own account, not the developer who made it.

## The gateway

An application that can post and cannot hear anything is a mail-merge. The
gateway is the socket it holds open.

```
POST /api/v1/applications/{applicationId}/gateway-ticket
```

The answer carries a ticket, good for one connection and for a minute. The
token never rides in a URL - a URL ends up in access logs, proxy logs and
referrer headers - so the ticket is what goes in the URL instead:

```
wss://{instance}/api/v1/gateway?application={applicationId}&ticket={ticket}
```

Then say what to hear:

```json
{ "op": "subscribe", "events": ["message.created", "member.joined"] }
```

The events are the same names the webhooks are handed, from the same
dispatch, so a bot and a webhook cannot see different events:

`message.created`, `member.joined`, `member.left`, `channel.created`,
`channel.deleted`, `role.created`, `role.updated`, `role.deleted`,
`command.created`.

A connection that has not said which events it wants hears nothing, and an
application only hears the events of the community it belongs to.

### What the gateway does not promise

An event is delivered while the socket is open. **Nothing is replayed**, and
nothing is queued for a socket that was closed: a bot that was not
connected missed what happened, and the messages it can read are still there
when it comes back. A socket that drops is reopened by the SDK, with a
pause that grows, and after a few tries it gives up and says so.

## Commands

A command is declared in the community, so a member sees it there. The
declaration needs a **person's** credential with `communities:write` and
`commands:write` - the server refuses an application on that route, because
a bot that could declare its own commands would be able to answer anything
it liked.

```
PUT /api/v1/communities/{communityId}/applications/{applicationId}/commands

{ "name": "ping", "description": "Answers with a word.", "response": "Pong." }
```

The response is a template, not a script. `{name}` is filled in with the
argument of that name, and `{name:something}` with the argument or with
`something` when the member left it out. Nothing else is substituted: a
response cannot reach into anything the declaration did not name, and there
is no expression evaluation anywhere on this path.

## Bot cards

Applications with `messages:write` and permission to post in the channel can
attach a plain-text card to a message in an unencrypted text channel. Use the existing message route:

```text
POST /api/v1/communities/{communityId}/channels/{channelId}/messages
```

```json
{
  "embeds": [
    {
      "title": "Status Bot is online",
      "description": "Scheduled maintenance is complete.",
      "fields": [{ "name": "Mode", "value": "Normal" }]
    }
  ]
}
```

A message can also include `content`, or be card-only. A request can contain
one to three cards. Limits per card: 128 characters for the title, 1,000 for
the description, and six fields with names of at most 80 characters and
values of at most 240 characters. The combined card text limit is 2,500
characters. Each card must contain text. Card text is not HTML, and the API
does not fetch URLs or accept images or other remote media for these cards.
The returned message distinguishes bot cards from link previews with
`kind: "bot-card"`.

## Taking one away

```
DELETE /api/v1/communities/{communityId}/applications/{applicationId}
```

The token stops working at once, the credential is revoked with it, and the
bot leaves the community - an application that is gone has no business
being a member, and a member that is still there could still be spoken for.
The messages it wrote stay where they are.

To keep an application but stop it for a while, disable it instead:

```
PATCH /api/v1/communities/{communityId}/applications/{applicationId}
{ "status": "disabled" }
```

A disabled application is switched off, not merely quiet: the token still
matches, so the status is checked at the door.

## Rate limits

A credential has a rate limit, enforced on every request it makes, and the
server sends a `Retry-After` header when it is over. The limits are per
credential, per community where it matters, and a single bot cannot use up
the instance's capacity for everybody else.

The SDK waits a `429` out, using the number the server sent, and only when
the wait is short enough to be worth it.

## The SDK

```ts
import { Client, Events } from '@trycord/bot';

const client = new Client({
  token: process.env.TRYCORD_BOT_TOKEN!,
  baseUrl: 'https://your-instance.example',
});

client.on(Events.MessageCreated, async (event) => {
  if (event.message?.content === '!ping') {
    await client.send(event.serverId!, event.channelId!, 'Pong.');
  }
});

await client.login();
```

See [the SDK's page](sdk.md) for the rest.

## When it does not work

| What you see | What it means |
|---|---|
| `401 API_KEY_INVALID` | the token was revoked, or the application was deleted |
| `403 INSUFFICIENT_SCOPE` | the credential does not hold the scope the route asks for; the message names it |
| `403 BOT_NOT_ALLOWED` | the route is not for applications, or the application is disabled |
| `403 PERMISSION_DENIED` | the community does not let this bot post in this channel |
| `404 NOT_FOUND` | the application is gone, or the token is not one of its credentials |
| nothing arrives on the socket | the application has not subscribed, or it is not connected |

The health report says what the instance thinks of the application:

```
GET /api/v1/communities/{communityId}/applications/{applicationId}/health
```

It is never a guess: every number in it comes from a row this instance
wrote.

## One runtime token for approved installs

The source application's bot token can post with `client.send(communityId,
channelId, text)` in multiple communities on the **same Trycord instance**.
Each destination must independently accept the app through an install link
that explicitly includes `messages:write`. Acceptance does not reveal the
source token. Store it only on the bot host.

This works for the versioned channel message POST only. Trycord resolves the
installed bot identity in the requested community and checks the active
source scopes, the approved destination grant, and the active installation
scopes. Community membership, the bot's channel permissions, and the
channel's encryption policy still apply. The destination can remove its
install without revoking the source token or other destinations. Rotate the
source token to replace it for all destinations, or use separate per-install
tokens where independent credential rotation is needed.

This does not add destination message reading, DMs, or Gateway subscriptions
to the source token. It does not install an application into a destination
automatically and does not work across separate Trycord instances.

## Account-owned applications

Create an application in the Developer Portal without first creating or owning
a community. This gives it an account owner, a stable public install link, and
one runtime credential. Creating an application alone does not grant access
to any community. It creates no hidden community or bot member.

Share the install link with a community manager. They sign in on the same
Trycord instance, choose a community they manage, and approve the displayed
posting capability. They never receive the runtime credential. The same link
works for other consenting managers and communities. An owner may stop new
installs without invalidating the link or existing installs. Either the owner
or a destination manager may uninstall from that destination independently.

Use `GET /api/v1/applications/self` to validate the credential; its
`communityId` is null. Use the existing SDK
`client.send(communityId, channelId, text)` for a permitted ordinary text
channel in a destination with an active installation. The installed bot's
identity, channel permission, and encryption restrictions apply to each
destination. The same token does not have destination read, gateway, DM,
admin, or cross-instance capabilities. Rotating it stops the previous token
without requiring managers to reinstall the bot.

Old community-owned applications, legacy targeted links, and previously
issued tokens are not converted or replaced by this feature.

### App-wide slash commands

Use the account-owned app token to declare a reply template once. No community
ID is part of the registration:

```ts
await client.registerGlobalCommand({
  name: 'status',
  description: 'Show the declared status',
  response: 'Mode: {state}',
  options: [{ name: 'state', type: 'choice', required: true, choices: ['ready', 'busy'] }],
});
```

Members type `/status state=ready` into an ordinary text channel. The server
answers as the bot member installed there. No installer is authorized by saving
a command, and no response is sent without an active grant and the bot's channel
posting permission. Encrypted channels do not run the command. Local community
commands retain precedence over app-wide commands of the same name; when two
app-wide commands have the same name, the earlier installation takes precedence.

Use `client.listGlobalCommands()` and `client.removeGlobalCommand(commandId)`,
or GET/PUT `/api/v1/applications/self/commands` and DELETE its `/{commandId}`
subroute. The limit is 100 declarations per app. Updating a declaration keeps
its ID and changes the answer for every active installation. These are stored,
server-rendered templates, not external interaction callbacks or Gateway access.

In an eligible channel, type `/` at the start of the composer to open the
picker. It shows app-wide commands for bots that are installed and allowed to
post there. Use the arrow keys and Enter/Tab, or tap a result, to fill the draft.
Choosing a result never sends it. The picker downloads a bounded, channel-scoped
catalog and filters prefixes locally; it does not send anything typed before
the actual message is submitted. Legacy local commands still take precedence
and remain usable by typing them.
