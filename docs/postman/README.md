# Odyssey API — Postman documentation

Postman Collection v2.1 for the Odyssey backend, plus the Socket.IO/WebSocket reference that v2.1 cannot store as requests.

| File | Purpose |
| --- | --- |
| [`Odyssey.postman_collection.json`](./Odyssey.postman_collection.json) | Importable Postman Collection v2.1 with all HTTP routes grouped by feature |
| `README.md` | Setup, authentication, validation and realtime (Socket.IO / WebSocket) guide |

## Import and variables

1. In Postman choose **Import** and select `Odyssey.postman_collection.json`.
2. Open the collection's **Variables** tab. The collection defines:

| Variable | Default | Used for |
| --- | --- | --- |
| `baseUrl` | `https://odysse.ir` | All HTTP requests; paths include `/api/v1/...` |
| `token` | *(empty)* | JWT sent in the `Cookie` header |
| `wsUrl` | `wss://ws.odysse.ir` | Socket.IO / WebSocket connection |

All HTTP requests use `{{baseUrl}}/api/v1/...`. nginx (`nginx-default.conf`) strips `/api/v1/` before proxying to the Bun/Express app on port `2020`, so the backend route for `{{baseUrl}}/api/v1/auth/login` is `/auth/login`. When calling the local backend directly there is no `/api/v1` prefix.

## Authentication

The backend authenticates with a 24-hour HS256 JWT stored in the **`token` cookie** — there is no `Authorization: Bearer` support.

- Protected requests in the collection send `Cookie: token={{token}}`.
- A collection-level **test script** runs after every response. Whenever a response sets/rotates the `token` cookie (`Set-Cookie`), the script saves the JWT into the collection variable `{{token}}`.
- Run **Auth > Login** first (or complete an email-verification / forgot-password link). To set the variable manually, copy only the value of the `token` cookie (not `token=`).
- Endpoints that rotate the JWT: **Login**, **Verify email**, **Forgot-password token link**, **Update profile**, **Upload profile picture**. Test scripts save the new value automatically.
- Endpoints that revoke the current JWT: **Logout** (`POST /user/info/logout`), **Delete account**, **Update profile**, **Upload profile picture** (last two revoke the old token while issuing a new one). After Logout/Delete account, `{{token}}` is stale and protected routes redirect to `/login`.
- On `/user/*` routes, a missing, invalid or revoked token returns `302 Location: /login` (not JSON `401`). Redirect following is disabled on those requests so Postman shows the real `302`; `400/401/404/500` errors are JSON `{ "state": "failed", "message": "...", "type": "..." }`.
- **Public routes:** all `/auth/*` routes, the health check, and currently `/members/*` (`app.ts` mounts `validateJWT` only under `/user`). Logout is not public: it lives at `POST /user/info/logout` and requires the `token` cookie.
- For two-user tests, the `token` collection variable is shared across tabs. Use a second Postman window/collection copy, or paste the second user's cookie directly into that request/socket's `Cookie` header.

## Collection layout

| Folder | Requests |
| --- | --- |
| **Auth** | Login, Sign up, Verify email, Resend verification email, Request password reset, Forgot-password token link |
| **Account** | Get current user, Update profile, Change password, Upload profile picture, Delete account, Logout |
| **Members** | Get member info, Search members by username |
| **Conversations** | List conversations |
| **Messages** | Get conversation messages |
| **Media** | Upload media, Get media download URL |
| **Realtime (Socket.IO)** | Reference folder for Socket.IO/WebSocket (collection v2.1 has no native WS request type) |
| **System** | Health check |

Every HTTP request has a Markdown description covering auth, validation, success shape and error cases.

## Validation reference

Validation rules come from the `express-validator` chains in `node/src/routes/**` and the helpers in `node/src/utils/regex.ts` / `validate.ts`.

| Field / input | Rule |
| --- | --- |
| `email` | Non-empty valid email address |
| `password` (login/signup) | String matching `^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{6,}$` |
| `new_password` (change) | Same strong-password regex **and** 6–24 characters |
| `old_password` | Non-empty string only (no regex/length check) |
| `username` | Non-empty string, 5–24 characters, `^[a-zA-Z0-9_]+$` (the error text says only lowercase, but uppercase is allowed by the regex) |
| `bio` | String, max **254** characters (the error message incorrectly says 160); empty string is allowed |
| `userid` (member info) | 24-character hex Mongo ObjectId |
| `username` (member search) | Non-empty `^[a-zA-Z0-9_]+$`; matched case-insensitively as a substring |
| `conversationId` | Route validator allows `^[0-9a-zA-Z]+$`; controller expects a valid 24-hex ObjectId |
| `limit` / `offset` | Required query integers: `limit` 0–10, `offset` >= 0 |
| `file_key` | Non-empty string |
| Uploads (`file`) | `multipart/form-data`, required field named `file`, max 20 MB (multer memory storage) |
| Socket `message_type` | `text`, `image`, `audio`, `video`, `document`, `location`, `sticker`, `gif` |
| Socket `message_text` | Required string on send/reply/new-PV events; max 255 characters. Empty text is stored as `" "`. The current handlers read `.length` without a missing-field guard. |

Error `type` values map to HTTP status codes: `input_error` 400, `creds_error` 401, `access_denied` 403, `not_found` 404 and `system_error` 500.

---

# Realtime — Socket.IO v4 / WebSocket

> **Why there are no WS requests inside the JSON:** Postman Collection v2.1 has no schema support for native WebSocket/Socket.IO request items. The **Realtime (Socket.IO)** folder carries the reference, and this section explains how to create the live request in Postman.

## Connect in Postman

1. Get a token: send **Auth > Login** (or verify/reset a link) so `{{token}}` is populated.
2. Click **New > Socket.IO** (recommended; Postman handles Engine.IO/Socket.IO framing).
3. URL: `{{wsUrl}}` = `wss://ws.odysse.ir`.
4. In request **Settings**: **Client version** = `v4` (server uses `socket.io@4.8.3`), **Handshake path** = `/socket.io/`.
5. In **Headers**: add `Cookie` = `token={{token}}`. (You can also disable the cookie jar for this request; the header is what the server reads.)
6. Click **Connect**.
7. Add listeners under **Events** for the server events you want to see (for example `message:send:ack`, `message:receive`), then emit client events with a JSON payload from the message bar.

### Raw WebSocket URL

If you use **New > WebSocket** instead of Socket.IO, connect to:

```
wss://ws.odysse.ir/socket.io/?EIO=4&transport=websocket
```

with the same `Cookie: token={{token}}` header. Raw mode requires Engine.IO v4 / Socket.IO v4 framing:

- Server sends Engine.IO open `0{"sid":"...","pingInterval":...,"pingTimeout":...}`.
- Send Socket.IO connect `40`; server replies with `40{"sid":"..."}`.
- Emit an event: `42["message:send",{...}]`; server events arrive as `42["message:receive",{...}]`.
- Reply to Engine.IO ping `2` with pong `3` (or listen for ping/pong according to the Postman WebSocket client).

Using Postman's **Socket.IO** request avoids manual framing. Postman's Socket.IO request does not support long-polling; that is fine because the server accepts WebSocket transport.

## Connection lifecycle and auth

- **Auth:** `authenticateSocket` reads the `token` cookie from the WebSocket/Engine.IO handshake and verifies the JWT (and checks `dead_sessions`). If the cookie is missing, invalid or revoked, the server emits `message` with `{ "error": "auth_error", "message": "Invalid auth token" }` and disconnects.
- **On connect:** the server joins the socket to every conversation room the user belongs to, broadcasts `status:online` to those rooms (`{ user_id }`), sets the user's DB status to `online`, and starts handling events.
- **On disconnect:** it broadcasts `status:offline` to the user's rooms (`{ user_id }`), sets DB status to `offline`, and removes the in-memory online mapping.
- **Rooms are automatic:** there are no `conversation:join` or `conversation:leave` handlers. If another client creates a new conversation while you are connected, reconnect (or start it with your own `new_pv_conversation`) so your socket has joined the new room.
- **No Socket.IO ack callbacks:** acknowledgements are plain events emitted back to the caller (`message:send:ack`, `message:send:reply:ack`, `message:edit:ack`, `message:delete:ack`, `conversation:pv:delete:ack`).
- **`track_id`:** a client-generated correlation id echoed in send/reply acks. It is not persisted or deduplicated by the backend.
- **Payload basics:** all ids (`conversation_id`, `message_id`, `reply_to`/`replied_to`, `new_user_id`) are 24-char hex ObjectId strings. `message_type` is one of `text`, `image`, `audio`, `video`, `document`, `location`, `sticker`, `gif`. `message_text` is required as a string limited to 255 characters; empty text is stored as a single space (`" "`), which lets media messages have empty captions. Upload the file first with **Media > Upload media**, then pass the returned `fileKey` as `attachment_key`. `sender_info` in receive events is the sender's protected user info (`_id`, `username`, `email`, `role`, `profile_pic`, `joined_at`, `bio`, `status`).

## Client → server events

### `message:send`

Send a message to an existing conversation the user belongs to. For media, upload first and pass `attachment_key` with `message_text: ""`.

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "message_text": "Hello!",
  "track_id": "msg-1710000000000-1",
  "message_type": "text"
}
```

Optional fields: `attachment_key`, `replied_to` (ObjectId).

- Sender receives `message:send:ack` `{ message_id, track_id }`.
- Other room members receive `message:receive` `{ conversation_id, message_id, message_text, message_type, attachment_key, sender_info, when }` (`when` is epoch milliseconds; `attachment_key` is `""` when absent).
- Other members: `error` `{ message }` for invalid type, missing `conversation_id`/`track_id`/`message_type`, text over 255, not being in the room, or DB failure.

### `message:send:reply`

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "message_text": "Replying to you",
  "reply_to": "665f1c2ab8f1a2c3d4e5f699",
  "track_id": "reply-1710000000000-1",
  "message_type": "text"
}
```

`reply_to` must be a message in the same conversation. Optional: `attachment_key`.

- Sender receives `message:send:reply:ack` `{ message_id, conversation_id, track_id }`.
- Other members receive `message:receive:reply` `{ conversation_id, message_id, message_text, message_type, attachment_key, replied_to, when, sender_info }` (`when` is an ISO date string here; `replied_to` is the replied message id).
- Errors: `message:send:reply:error` `{ message, conversation_id, track_id }` when the target message is missing/wrong conversation or the socket is not in the room; generic `error` for invalid data/type/length/storage.

### `seen`

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Marks `seen_by.<userId> = now` on that message (must belong to the conversation and the socket must be in the room).

- Other room members receive `message:seen` `{ conversation_id, message_id }`.
- There is **no ack event** to the caller.
- Errors (`seen:error`): `{ message: "Invalid data" }` or `{ message: "Coulnd't seen message" }`, and on message-not-found a full `{ state: "failed", message: "Coulnd't find message", type: "not_found" }`.

### `message:edit`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699",
  "new_message": "Edited text"
}
```

Only the original sender can edit; `new_message` must be <= 255 characters. Sets `edited: true` and `edited_at`.

- Sender receives `message:edit:ack` `{ message: "Message edited successfully" }` (note: no `message_id`).
- Other members receive `message:edited` `{ message_id, new_message, conversation_id }`.
- Errors: `message:edit:error` `{ message }` (not found, access denied, too long, DB failure).

### `message:delete:for_all`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Only the original sender can delete for everyone. The conversation's last message is updated if needed.

- Sender receives `message:delete:ack` `{ message: "Message deleted successfully", message_id }`.
- Other members receive `message:deleted` `{ message_id, conversation_id, is_last_message }`.
- If this was the only message left in the conversation, the handler delegates to `conversation:pv:delete` with `delete_for: "all"` and returns; the sender receives `conversation:pv:delete:ack` and others receive `conversation:pv:deleted` instead.
- Errors: `message:delete:error` `{ message, message_id? }` (or `conversation:pv:delete:error` on the delegated path).

### `message:delete:for_me`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Adds the current user to the message's `deleted_for` array and updates the user's `last_message_id` if needed. The socket must be in the conversation room.

- Sender receives `message:delete:ack` `{ message: "Message deleted successfully", message_id }`.
- Current implementation also emits `message:deleted` `{ message_id, conversation_id, is_last_message }` to the rest of the room.
- If this was the sender's last remaining message in the conversation, the handler delegates to `conversation:pv:delete` with `delete_for: "me"` and returns; the sender receives `conversation:pv:delete:ack` instead.
- Errors: `message:delete:for_me:error` `{ message, message_id }` for not found/no room access, or `message:delete:error` for last-message lookup/update failures.

### `new_pv_conversation`

Starts a one-to-one conversation and stores the first message. Use a valid user id from **Members > Search members by username**.

```json
{
  "new_user_id": "665f1c2ab8f1a2c3d4e5f603",
  "message_text": "Hi, let's chat!",
  "track_id": "newpv-1710000000000-1",
  "message_type": "text"
}
```

Optional: `attachment_key`. (`date` is part of the event type but the current handler ignores it.)

- Sender receives `message` `{ message: "Conversation created", conversationId }` and `message:send:ack` `{ message_id, track_id }`.
- If the target user is online: target's socket joins the new room, target receives `new_pv_conversation` `{ conversation_id }`, and then `message:receive` with the first message.
- If a PV conversation already exists, the server emits `error` `{ message: "You already have conversation with this user", conversation_id }`.
- Other errors come through `error` `{ message }` (invalid type, too long, invalid data, DB failure).

### `conversation:pv:delete`

Only works for `pv` conversations (groups are rejected). `delete_for` must be `"me"` or `"all"`.

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "delete_for": "me"
}
```

- `"me"`: records `deleted_for.<userId> = now` (the conversation document remains); sender receives `conversation:pv:delete:ack` `{ message: "Conversation deleted successfully", conversation_id }`.
- `"all"`: deletes all messages and the conversation document; sender receives the same ack, other room members receive `conversation:pv:deleted` `{ conversation_id }`, then all sockets are removed from the room.
- Errors: `conversation:pv:delete:error` `{ message, conversation_id }`; `message` is `Invalid delete_for parameter value`, `Access denied`, `Couldn't delete conversation`, or a service error message.

## Server → client events to listen for

| Event | Payload | When |
| --- | --- | --- |
| `message:send:ack` | `{ message_id, track_id }` | Sender after `message:send` or `new_pv_conversation` |
| `message:receive` | `{ conversation_id, message_id, message_text, message_type, attachment_key, sender_info, when }` | Other room members after send; `when` is epoch ms |
| `message:send:reply:ack` | `{ message_id, conversation_id, track_id }` | Sender after `message:send:reply` |
| `message:receive:reply` | `{ conversation_id, message_id, message_text, message_type, attachment_key, replied_to, when, sender_info }` | Other room members after reply; `when` is an ISO date string |
| `message:send:reply:error` | `{ message, conversation_id, track_id }` | Reply target not found/wrong conversation or no room access |
| `message:seen` | `{ conversation_id, message_id }` | Other room members when someone marks a message seen |
| `message:edited` | `{ message_id, new_message, conversation_id }` | Other room members after an edit |
| `message:edit:ack` | `{ message: "Message edited successfully" }` | Sender after a successful edit |
| `message:edit:error` | `{ message }` | Edit failed |
| `message:deleted` | `{ message_id, conversation_id, is_last_message }` | Room members after delete-for-all; also emitted for delete-for-me in the current implementation. Not sent when the handler delegates to `conversation:pv:delete`. |
| `message:delete:ack` | `{ message, message_id }` | Deleter after either delete event on the normal path |
| `message:delete:error` | `{ message, message_id? }` | Delete-for-all failures and last-message/update failures |
| `message:delete:for_me:error` | `{ message, message_id }` | Delete-for-me not found/no room access |
| `new_pv_conversation` | `{ conversation_id }` | Online target when another user starts a PV conversation |
| `conversation:pv:delete:ack` | `{ message, conversation_id }` | Deleter after `conversation:pv:delete`, including when a delete event delegates to it |
| `conversation:pv:deleted` | `{ conversation_id }` | Other room members after delete-for-all (including the delegated path) |
| `conversation:pv:delete:error` | `{ message, conversation_id }` | Invalid `delete_for`, no access, group conversation, or DB failure |
| `seen:error` | `{ message }` or `{ state, message, type }` | Invalid ids, not in room, or message not found |
| `error` | `{ message, conversation_id?, track_id?, message_id? }` | Validation/backend errors from send/new-pv/etc. |
| `status:online` / `status:offline` | `{ user_id }` | Shared conversation rooms on connect/disconnect |
| `message` | `{ message: "Conversation created", conversationId }` or `{ error: "auth_error", message: "Invalid auth token" }` | New PV created (sender) / auth failure |

## Quick two-user realtime check

1. In tab A, login as user A via **Auth > Login**. Connect a Socket.IO request with `Cookie: token={{token}}` and listen for `message:send:ack` and `message:receive`.
2. In tab B (different Postman window or after copying the token), connect user B's socket using user B's cookie value in the header.
3. On user A's socket, emit `new_pv_conversation` with `new_user_id` = user B's id, `track_id`, `message_type: "text"`, and some `message_text`. User B should see `new_pv_conversation` then `message:receive`; user A should see `message` (conversation created) and `message:send:ack`.
4. Both sockets are now in the new room and can emit `message:send`, `seen`, `message:edit`, and the delete events.
5. If B's socket was connected after A created the conversation, B is auto-joined on connect. If B connects after A sends and never saw the events, B can fetch history via **Messages > Get conversation messages**.