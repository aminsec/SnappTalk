# Odyssey Backend Architecture & API Reference

A single newcomer-friendly guide to the Odyssey backend: how it is deployed, how the code is layered, how data is modeled, and how HTTP, Socket.IO, and Postman fit together. The diagrams use Mermaid and render in GitHub, GitLab, and most Markdown viewers.

> Postman collection: [`Odyssey.postman_collection.json`](./postman/Odyssey.postman_collection.json)

## The 30-second version

- **One Bun + TypeScript server** exposes both an **Express REST API** and a **Socket.IO realtime server** on port `2020`.
- **Nginx** sits in front of it: it terminates TLS, serves the built React SPA, proxies `/api/v1/*` to Express, proxies `ws.odysse.ir` to Socket.IO, and serves MinIO files for profile pictures and media downloads.
- **HTTP is used for reads and account actions**: auth, profiles, member search, conversation list, message history, and media upload/download.
- **Socket.IO is used for realtime chat writes and presence**: sending, replying, editing, deleting, seen receipts, new private conversations, and online/offline status.
- **MongoDB** stores users, conversations, messages, and revoked tokens. **MinIO** stores profile pictures and chat media. **RabbitMQ** queues outbound email, which a separate **workers** container sends through **Resend**.
- **Authentication** is a 24-hour HS256 JWT stored in the `token` cookie. There is no `Authorization: Bearer` support. The same cookie authenticates HTTP requests and the Socket.IO handshake.

---

## 1. System overview

```mermaid
flowchart LR
    Browser["Browser<br/>React SPA + Socket.IO client"]

    subgraph Edge[Nginx - mongox container - ports 80/443]
        Nginx["TLS termination + reverse proxy<br/>odysse.ir and ws.odysse.ir"]
    end

    subgraph Backend[Bun backend - mongox container - port 2020]
        HTTP["Express HTTP API"]
        WS["Socket.IO server"]
        Services["Services + Mongoose models"]
        Producer["Email producer"]
        HTTP --> Services
        WS --> Services
        Services --> Producer
    end

    subgraph Worker[workers container]
        Consumer["Email consumer"]
    end

    subgraph Infra[Stateful services]
        Mongo[("MongoDB 7")]
        Minio[("MinIO S3<br/>profilepics + media")]
        Rabbit[("RabbitMQ<br/>email_queue + email_queue.dlq")]
    end

    Resend["Resend API"]

    Browser -->|"HTTPS /api/v1/*"| Nginx
    Browser -->|"WSS /socket.io"| Nginx
    Nginx -->|"/api/v1/* -> 127.0.0.1:2020"| HTTP
    Nginx -->|"ws.odysse.ir -> 127.0.0.1:2020"| WS
    Nginx -->|"/statics/images/* and /download/*"| Minio
    Nginx -.->|"serves built React SPA"| Browser
    Services --> Mongo
    Services --> Minio
    Producer -->|"publish job"| Rabbit
    Rabbit -->|"consume job"| Consumer
    Consumer -->|"render template and send"| Resend
    Consumer -.->|"nack / retry / DLQ"| Rabbit
```

### How deployment fits together

- The Docker image contains Nginx, Bun, the backend source (`/up/node`), and the built frontend (`/up/react/dist`).
- The `mongox` Compose service runs `entrypoint.sh`: it starts Nginx, then runs `bun --preload ./shim.js --env-file=src/.env src/index.ts`.
- The `workers` Compose service uses the same image but overrides the entrypoint and runs `bun --env-file=.env workers.ts`.
- MongoDB, MinIO, and RabbitMQ are separate Compose services with persistent volumes.
- RabbitMQ is currently only used for outbound email.

### Nginx routes

| Public URL | Goes to |
| --- | --- |
| `https://odysse.ir/api/v1/*` | Express on `127.0.0.1:2020`, **with `/api/v1/` stripped** |
| `https://ws.odysse.ir/*` | Socket.IO on `127.0.0.1:2020` (WebSocket upgrade headers set) |
| `https://odysse.ir/statics/images/*` | MinIO `profilepics` bucket |
| `https://odysse.ir/download/*` | MinIO root (used by presigned media URLs) |
| `https://odysse.ir/*` | Static SPA from `/up/react/dist`, falling back to `index.html` |

> All HTTP requests in the Postman collection use `{{baseUrl}}/api/v1/...` (for example `https://odysse.ir/api/v1/auth/login`). Nginx strips `/api/v1/` before proxying to the Bun/Express app on port `2020`, so the backend route is `/auth/login`. When calling the local backend directly there is no `/api/v1` prefix. Email links are generated with `/api/v1` because they go through Nginx.

---

## 2. Code map and layers

```mermaid
flowchart TB
    Entry["src/index.ts -> src/server.ts"]
    WorkerEntry["src/workers.ts"]

    subgraph HTTPPath[HTTP path]
        App["app.ts<br/>helmet, rate limit, JSON 5MB, cookies"]
        AuthMW["validateJWT<br/>mounted only on /user/*"]
        Routes["routes/**<br/>express-validator chains"]
        Controllers["controllers/**<br/>request/response handling"]
        App --> AuthMW --> Routes --> Controllers
    end

    subgraph RealtimePath[Realtime path]
        SocketAuth["authenticateSocket"]
        SocketRoutes["socket/socket.routes.ts"]
        SocketEvents["socket/events/*"]
        SocketAuth --> SocketRoutes --> SocketEvents
    end

    Services["services/**<br/>business logic + access checks"]
    Models["models/**<br/>Mongoose schemas"]
    Mongo[("MongoDB")]
    Minio[("MinIO S3")]
    Producer["producers/email.ts"]
    Rabbit[("RabbitMQ")]
    Consumer["workers/email.ts"]
    Provider["providers/email.ts -> Resend"]

    Entry --> App
    Entry --> SocketAuth
    Controllers --> Services
    SocketEvents --> Services
    Services --> Models --> Mongo
    Controllers --> Minio
    Services --> Minio
    Controllers --> Producer --> Rabbit
    WorkerEntry --> Consumer
    Rabbit --> Consumer --> Provider
```

### Directory responsibilities

| Path under `node/src/` | Responsibility |
| --- | --- |
| `server.ts` | Bootstraps MongoDB, RabbitMQ, MinIO bucket checks, Socket.IO, and the HTTP server |
| `app.ts` | Builds Express app, global middleware, top-level route mounts |
| `workers.ts` | Separate process entry point for background jobs |
| `config/` | Clients/connections for MongoDB, RabbitMQ, MinIO, Socket.IO, Resend |
| `routes/` | URL definitions and `express-validator` validation rules |
| `middlewares/` | JWT auth, Socket.IO auth, Multer uploads, validation error formatting |
| `controllers/` | Parse HTTP input, call services, send responses/cookies/redirects |
| `services/` | Business logic and DB/S3 operations, shared by HTTP and Socket.IO |
| `models/` | Mongoose schemas and indexes: User, Conversation, Message, DeadSession |
| `socket/` | Socket.IO event registration and realtime event handlers |
| `producers/` | Publishes jobs to RabbitMQ |
| `providers/` | Sends rendered email through Resend |
| `workers/` | RabbitMQ consumers |
| `utils/` | JWT helpers, response/error helpers, access checks, email template rendering |
| `types/` | TypeScript interfaces for DB documents, payloads, and events |
| `constants/` | Queue names and safe user projection fields |
| `templates/emails/` | HTML email templates with `{{PLACEHOLDER}}` values |

### HTTP request pipeline

1. `trust proxy`, IP rate limit (`300 requests / 10 minutes`), Helmet, JSON body parser (`5 MB` limit), cookie parser.
2. Route matching under `/members`, `/auth`, `/user/info`, `/user/conversations`, `/user/messages`, `/user/media`.
3. `/user/*` passes through `validateJWT` first. Missing, invalid, revoked, or deleted-account tokens get a `302` redirect to `/login`.
4. Route-specific `express-validator` checks, then `checkThereIsAnyError` returns a JSON `400` on validation failure.
5. Controller calls one or more services and responds with `sendResponse` / `showError`.

### Error response shape

Errors use `{ "state": "failed", "message": "...", "type": "..." }`. The `type` maps to HTTP status:

| `type` | HTTP status |
| --- | --- |
| `input_error` | `400` |
| `creds_error` | `401` |
| `access_denied` | `403` |
| `not_found` | `404` |
| `system_error` | `500` |

---

## 3. Data model

```mermaid
erDiagram
    USER ||--o{ MESSAGE : sends
    CONVERSATION ||--o{ MESSAGE : contains
    USER }o--o{ CONVERSATION : members
    MESSAGE ||--o| MESSAGE : replied_to

    USER {
        ObjectId _id PK
        string email
        string username
        string password
        string profile_pic
        string role
        Date joined_at
        string bio
        string status
        boolean verified
        boolean deleted_account
        Date deleted_at
        string email_verify_token
        Date email_verify_token_expires_at
        Date email_verify_token_requested_at
        string forgot_password_token
        Date forgot_password_token_expires_at
        Date forgot_password_token_requested_at
    }

    CONVERSATION {
        ObjectId _id PK
        string type
        string group_name
        string group_avatar
        ObjectIdList members
        Map last_message_id
        Map deleted_for
        Date created_at
    }

    MESSAGE {
        ObjectId _id PK
        ObjectId sender FK
        ObjectId conversation_id FK
        string type
        string content
        string attachment_key
        Map seen_by
        boolean edited
        Date edited_at
        Date created_at
        ObjectId replied_to FK
        ObjectIdList deleted_for
    }

    DEAD_SESSION {
        ObjectId _id PK
        string token
        Date created_at
    }
```

### Collection details and indexes

- **User**
  - Passwords are hashed with `Bun.password.hash`; verification/reset tokens are stored as SHA-256 hashes while the raw token goes in the email link.
  - Unique partial indexes on `username` and `email` only apply while `deleted_account: false`, allowing soft-deleted accounts to share anonymized values.
  - Unique partial indexes on `email_verify_token` and `forgot_password_token` when they are strings.
  - TTL index on `joined_at` deletes unverified users 24 hours after signup.
  - Verification token expires after 30 minutes; resend is allowed after a 15-minute cooldown. Reset token expires after 30 minutes; requesting another reset has a 30-minute cooldown.
- **Conversation**
  - `members` holds User refs; indexed for "find conversations containing this user".
  - `type` is `"group" | "pv"`, but **only 1-to-1 (`pv`) workflows are implemented today**; group fields and schema support are placeholders.
  - `last_message_id` is a per-user map (`userId -> messageId`) so each participant can point at a different last message after delete-for-me.
  - `deleted_for` is a per-user map (`userId -> Date`): a soft-deleted conversation hides older history from that user.
  - Unique partial index on `group_name` when it is a string.
- **Message**
  - `seen_by` is a map (`userId -> Date`), initialized with the sender's ID and time on creation.
  - `deleted_for` is an array of User IDs for per-user deletion (delete-for-me); delete-for-all removes the document.
  - `replied_to` references another Message and is populated on history queries with `_id type content`.
  - Indexes: `(conversation_id, created_at desc)` for history, `(created_at desc)`, and a unique partial index on `attachment_key` when it is a string.
  - `content` is required; socket handlers store `" "` when a message has empty caption text. Max message length is 255 characters in socket handlers.
- **DeadSession**
  - Stores revoked JWT strings on logout, account deletion, and token rotation.
  - TTL index deletes entries 24 hours after creation, matching the JWT lifetime.

> ObjectId references are application-level relationships, not database-enforced foreign keys. Access checks happen in services such as `checkUserHasAccessToConversation`.

---

## 4. HTTP API reference

External paths are shown with `/api/v1` (the Nginx prefix). The Express app itself mounts them without that prefix.

| Method and external path | Auth | What it does |
| --- | --- | --- |
| `GET /` | Public | Health check, returns `Hello World!` |
| `POST /api/v1/auth/login` | Public | Validates email/password, checks verified and not deleted, sets 24h JWT cookie |
| `POST /api/v1/auth/signup` | Public | Rejects taken/awaiting-verification email or taken username; creates unverified user; queues verify-email job; returns `202` |
| `GET /api/v1/auth/verify-email/:token` | Public | Hashes token, marks user verified, clears verify fields, sets JWT cookie, redirects `301` to `/chat` |
| `POST /api/v1/auth/verify-email/resend` | Public | Rotates verify token if unverified and cooldown passed; queues verify-email job |
| `POST /api/v1/auth/forgot-password` | Public | For verified users, stores reset token if cooldown allows and queues reset email; response is intentionally the same whether or not email exists |
| `GET /api/v1/auth/forgot-password/:token` | Public | Validates and clears reset token, sets JWT cookie, redirects `301` to `/chat` |
| `GET /api/v1/members/:userid/info` | Public* | Returns protected user info for a user ID |
| `GET /api/v1/members/:username/search` | Public* | Case-insensitive substring search over verified, non-deleted users |
| `GET /api/v1/user/info` | JWT | Returns current user's protected info |
| `PUT /api/v1/user/info` | JWT | Updates username, email, and bio after uniqueness checks; revokes old token and sets a fresh JWT |
| `PUT /api/v1/user/info/password` | JWT | Verifies old password and stores a new password hash |
| `POST /api/v1/user/info/profile` | JWT | Multipart `file` up to 20 MB; deletes old profile pic from MinIO unless default, uploads new one, updates DB, rotates JWT |
| `POST /api/v1/user/info/logout` | JWT | Disconnects user's socket, revokes current JWT, redirects to `/login` |
| `DELETE /api/v1/user/info/delete-account` | JWT | Soft-deletes/anonymizes account, revokes token, redirects to `/login` |
| `GET /api/v1/user/conversations` | JWT | Lists user's conversations with last message, contact info for PVs, and unread message counts |
| `GET /api/v1/user/messages/:conversationId?limit=&offset=` | JWT | Paginated message history, newest first; `limit` 1–10, `offset >= 0`; hides messages deleted for the user and messages before the user's conversation-delete timestamp |
| `POST /api/v1/user/media/upload` | JWT | Multipart `file` up to 20 MB into MinIO `media` bucket; returns `{ "state": "success", "fileKey": "..." }` |
| `POST /api/v1/user/media/download` | JWT | Looks up a message by `file_key`, verifies user belongs to its conversation, returns a 1-hour presigned `/download/...` URL |

\* `validateJWT` is mounted only on `/user`, so `/members/*` is currently publicly accessible.

### Validation reference

Validation rules come from the `express-validator` chains in `node/src/routes/**` and the helpers in `node/src/utils/regex.ts` and `node/src/utils/validate.ts`.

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
| `limit` / `offset` | Required query integers: `limit` 1–10, `offset >= 0` |
| `file_key` | Non-empty string |
| Uploads (`file`) | `multipart/form-data`, required field named `file`, max 20 MB (Multer memory storage) |
| Socket `message_type` | `text`, `image`, `audio`, `video`, `document`, `location`, `sticker`, `gif` |
| Socket `message_text` | Required string on send/reply/new-PV events; max 255 characters. Empty text is stored as `" "`. The current handlers read `.length` without a missing-field guard |

### Authentication and session lifecycle

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Express API
    participant DB as MongoDB
    participant MQ as RabbitMQ
    participant W as Email worker
    participant R as Resend

    C->>API: POST /api/v1/auth/signup
    API->>DB: create User (verified=false, hashed verify token)
    API->>MQ: publish email_queue verify-email job
    API-->>C: 202 Email sent
    MQ->>W: consume job
    W->>R: send link /api/v1/auth/verify-email/:rawToken
    C->>API: GET /api/v1/auth/verify-email/:rawToken
    API->>DB: hash token, match unexpired token, set verified=true
    API-->>C: 301 /chat + Set-Cookie token=JWT
```

**Session details**

- JWT payload: `_id`, `email`, `username`, `profile_pic`, `role`, `joined_at`; signed with `HS256`, expires in 24 hours.
- Cookie: `token=...; path=/; sameSite=lax; domain=.odysse.ir; Max-Age=86400`.
- On every validation, the server checks the signature, checks `dead_sessions` for revocation, and confirms the user still exists with `verified: true` and `deleted_account: false`.
- Authenticate HTTP requests by sending `Cookie: token=<JWT>`; there is no `Authorization: Bearer` support. Socket.IO uses the same cookie in the handshake header.

**Token rotation and revocation**

| Action | Effect on JWT |
| --- | --- |
| Login | Sets a new `token` cookie |
| Verify email link | Sets a new `token` cookie and redirects `301` to `/chat` |
| Forgot-password token link | Sets a new `token` cookie and redirects `301` to `/chat` |
| Update profile (`PUT /user/info`) | Revokes the current token and sets a fresh cookie |
| Upload profile picture (`POST /user/info/profile`) | Revokes the current token and sets a fresh cookie |
| Logout (`POST /user/info/logout`) | Disconnects the user's socket, revokes the current token, redirects to `/login` |
| Delete account (`DELETE /user/info/delete-account`) | Revokes the current token, redirects to `/login` |

**Public vs protected routes**

- **Public routes:** all `/auth/*` routes, the health check `GET /`, and currently `/members/*` (`app.ts` mounts `validateJWT` only under `/user`).
- **Protected `/user/*` routes:** a missing, invalid, revoked, or deleted-account token returns `302 Location: /login` rather than a JSON `401`.
- Logout is not public: it lives at `POST /user/info/logout` and requires the `token` cookie.

### Postman collection

Import [`docs/postman/Odyssey.postman_collection.json`](./postman/Odyssey.postman_collection.json) into Postman (Collection v2.1). It groups all HTTP requests by feature and includes a **Realtime (Socket.IO)** reference folder, because Postman Collection v2.1 cannot store native WebSocket requests.

**Collection variables**

| Variable | Default | Used for |
| --- | --- | --- |
| `baseUrl` | `https://odysse.ir` | All HTTP requests; paths include `/api/v1/...` |
| `token` | *(empty)* | JWT sent in the `Cookie` header |
| `wsUrl` | `wss://ws.odysse.ir` | Socket.IO / WebSocket connection |

**Collection layout**

| Folder | Requests |
| --- | --- |
| **Auth** | Login, Sign up, Verify email, Resend verification email, Request password reset, Forgot-password token link |
| **Account** | Get current user, Update profile, Change password, Upload profile picture, Delete account, Logout |
| **Members** | Get member info, Search members by username |
| **Conversations** | List conversations |
| **Messages** | Get conversation messages |
| **Media** | Upload media, Get media download URL |
| **Realtime (Socket.IO)** | Reference folder for Socket.IO/WebSocket requests |
| **System** | Health check |

**How authentication works in Postman**

- Protected HTTP requests send `Cookie: token={{token}}`.
- A collection-level test script runs after every response. Whenever a response sets or rotates the `token` cookie (`Set-Cookie`), the script saves the JWT into the `{{token}}` collection variable.
- Run **Auth > Login** first, or complete an email-verification / forgot-password link, to populate `{{token}}`. To set it manually, copy only the cookie value (not `token=`).
- Test scripts save the new `{{token}}` automatically for the endpoints that rotate it: Login, Verify email, Forgot-password token link, Update profile, and Upload profile picture.
- After Logout or Delete account, `{{token}}` is stale and protected routes redirect to `/login`.
- Redirect following is disabled on protected requests in the collection so Postman shows the real `302` instead of following it.
- For two-user tests, `{{token}}` is shared across tabs/requests. Use a second Postman window or collection copy, or paste the second user's cookie directly into that request's/socket's `Cookie` header.

---

## 5. Realtime API (Socket.IO v4 / WebSocket)

### Connection lifecycle

```mermaid
sequenceDiagram
    participant C as Client
    participant IO as Socket.IO server
    participant MW as authenticateSocket
    participant DB as MongoDB
    participant Rooms as Conversation rooms

    C->>IO: WebSocket handshake with token cookie
    IO->>MW: run socket middleware
    MW->>MW: parse cookie, validate JWT + dead_sessions + active verified user
    alt Invalid or missing token
        MW-->>C: emit message auth_error, disconnect
    else Valid token
        MW->>IO: attach socket.userInfo
        IO->>DB: find conversations where members contains user
        IO->>Rooms: socket.join each conversation _id room
        IO->>IO: onlineUsers.set(userId, socketId)
        IO->>Rooms: emit status:online to all joined rooms
        IO->>DB: set User.status = online
        IO->>IO: register event handlers
    end
```

- **Auth:** `authenticateSocket` reads the `token` cookie from the WebSocket/Engine.IO handshake and verifies the JWT plus `dead_sessions` and active/verified user state. If the cookie is missing, invalid, or revoked, the server emits `message` with `{ "error": "auth_error", "message": "Invalid auth token" }` and disconnects.
- **On connect:** the server joins the socket to every conversation room the user belongs to, broadcasts `status:online` to those rooms (`{ user_id }`), sets the user's DB status to `online`, and starts handling events.
- **On disconnect:** it broadcasts `status:offline` to the user's rooms (`{ user_id }`), sets DB status to `offline`, and removes the in-memory online mapping.
- **Rooms are automatic:** there are no `conversation:join` or `conversation:leave` handlers. Existing conversations are joined on connect. When a new PV is created, an online target socket is explicitly joined to the new room; offline users join the room on their next connection.
- **Presence broadcasts** go to the user's conversation rooms as `status:online` / `status:offline` with `{ user_id }`.
- **No Socket.IO ack callbacks:** acknowledgements are plain events emitted back to the caller (`message:send:ack`, `message:send:reply:ack`, `message:edit:ack`, `message:delete:ack`, `conversation:pv:delete:ack`), not Socket.IO callback acknowledgements.
- **`track_id`:** a client-generated correlation ID echoed in send/reply acks. It is not persisted or deduplicated by the backend.
- **Payload basics:** all IDs (`conversation_id`, `message_id`, `reply_to`/`replied_to`, `new_user_id`) are 24-char hex ObjectId strings. `message_type` is one of `text`, `image`, `audio`, `video`, `document`, `location`, `sticker`, `gif`. `message_text` is required as a string limited to 255 characters; empty text is stored as a single space (`" "`), which lets media messages have empty captions. Upload the file first with **Media > Upload media**, then pass the returned `fileKey` as `attachment_key`. `sender_info` in receive events is the sender's protected user info (`_id`, `username`, `email`, `role`, `profile_pic`, `joined_at`, `bio`, `status`).

### Connecting from Postman

1. Get a token: send **Auth > Login** (or verify/reset a link) so `{{token}}` is populated.
2. Click **New > Socket.IO** (recommended; Postman handles Engine.IO/Socket.IO framing).
3. URL: `{{wsUrl}}` = `wss://ws.odysse.ir`.
4. In request **Settings**: **Client version** = `v4` (server uses `socket.io@4.8.3`), **Handshake path** = `/socket.io/`.
5. In **Headers**: add `Cookie` = `token={{token}}`. (You can also disable the cookie jar for this request; the header is what the server reads.)
6. Click **Connect**.
7. Add listeners under **Events** for the server events you want to see (for example `message:send:ack` and `message:receive`), and emit client events with a JSON payload from the message bar.

**Raw WebSocket URL**

If you use **New > WebSocket** instead of **New > Socket.IO**, connect to:

```
wss://ws.odysse.ir/socket.io/?EIO=4&transport=websocket
```

with the same `Cookie: token=...` header. Raw mode requires Engine.IO v4 / Socket.IO v4 framing:

- Server sends Engine.IO open `0{"sid":"...","pingInterval":...,"pingTimeout":...}`.
- Send Socket.IO connect `40`; server replies with `40{"sid":"..."}`.
- Emit an event: `42["message:send",{...}]`; server events arrive as `42["message:receive",{...}]`.
- Reply to Engine.IO ping `2` with pong `3` (or listen for ping/pong according to the Postman WebSocket client).

Using Postman's Socket.IO request avoids manual framing. Postman's Socket.IO request does not support long-polling; that is fine because the server accepts WebSocket transport.

### Sending a message (happy path)

```mermaid
sequenceDiagram
    participant A as Sender socket
    participant S as Socket.IO handler
    participant DB as MongoDB
    participant R as Conversation room

    A->>S: message:send {conversation_id, message_text, track_id, message_type}
    S->>S: validate type, fields, <=255 chars, socket.rooms.has(conversation_id)
    S->>DB: create Message (seen_by[sender] = now)
    DB-->>S: message_id
    S->>DB: update Conversation.last_message_id for all members
    S->>R: message:receive (everyone except sender)
    S-->>A: message:send:ack {message_id, track_id}
```

For media messages, the client first calls `POST /api/v1/user/media/upload` over HTTP, then sends a Socket.IO event with `attachment_key` set to the returned `fileKey`.

### Client-to-server events

#### `message:send`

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

- Sender receives `message:send:ack` `{ "message_id": "...", "track_id": "..." }`.
- Other room members receive `message:receive` `{ "conversation_id": "...", "message_id": "...", "message_text": "...", "message_type": "text" | "...", "attachment_key": "...", "sender_info": {...}, "when": 1710000000000 }` (`when` is epoch milliseconds; `attachment_key` is `""` when absent).
- Other members receive `error` `{ "message": "..." }` for invalid type, missing `conversation_id`/`track_id`/`message_type`, text over 255 characters, not being in the room, or DB failure.

#### `message:send:reply`

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "message_text": "Replying to you",
  "reply_to": "665f1c2ab8f1a2c3d4e5f699",
  "track_id": "reply-1710000000000-1",
  "message_type": "text"
}
```

`reply_to` must be a message in the same conversation. Optional: `attachment_key`. It creates a new message whose `replied_to` points to the target.

- Sender receives `message:send:reply:ack` `{ "message_id": "...", "conversation_id": "...", "track_id": "..." }`.
- Other members receive `message:receive:reply` `{ "conversation_id": "...", "message_id": "...", "message_text": "...", "message_type": "text" | "...", "attachment_key": "...", "replied_to": "...", "when": "ISO date string", "sender_info": {...} }` (`when` is an ISO date string here; `replied_to` is the replied message ID).
- Errors: `message:send:reply:error` `{ "message": "...", "conversation_id": "...", "track_id": "..." }` when the target message is missing/wrong conversation or the socket is not in the room; generic `error` for invalid data/type/length/storage.

#### `seen`

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Marks `seen_by.<userId> = now` on that message (must belong to the conversation and the socket must be in the room).

- Other room members receive `message:seen` `{ "conversation_id": "...", "message_id": "..." }`.
- There is **no ack event** to the caller.
- Errors (`seen:error`): `{ "message": "Invalid data" }` or `{ "message": "Coulnd't seen message" }`, and on message-not-found a full `{ "state": "failed", "message": "Coulnd't find message", "type": "not_found" }`.

#### `message:edit`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699",
  "new_message": "Edited text"
}
```

Only the original sender can edit; `new_message` must be at most 255 characters. Sets `edited: true` and `edited_at`.

- Sender receives `message:edit:ack` `{ "message": "Message edited successfully" }` (note: no `message_id`).
- Other members receive `message:edited` `{ "message_id": "...", "new_message": "...", "conversation_id": "..." }`.
- Errors: `message:edit:error` `{ "message": "..." }` (not found, access denied, too long, DB failure).

#### `message:delete:for_all`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Only the original sender can delete for everyone. The conversation's last message is updated if needed.

- Sender receives `message:delete:ack` `{ "message": "Message deleted successfully", "message_id": "..." }`.
- Other members receive `message:deleted` `{ "message_id": "...", "conversation_id": "...", "is_last_message": true | false }`.
- If this was the only message left in the conversation, the handler delegates to `conversation:pv:delete` with `delete_for: "all"` and returns; the sender receives `conversation:pv:delete:ack` and others receive `conversation:pv:deleted` instead.
- Errors: `message:delete:error` `{ "message": "...", "message_id": "..." }` (or `conversation:pv:delete:error` on the delegated path).

#### `message:delete:for_me`

```json
{
  "message_id": "665f1c2ab8f1a2c3d4e5f699"
}
```

Adds the current user to the message's `deleted_for` array and updates the user's `last_message_id` if needed. The socket must be in the conversation room.

- Sender receives `message:delete:ack` `{ "message": "Message deleted successfully", "message_id": "..." }`.
- Current implementation also emits `message:deleted` `{ "message_id": "...", "conversation_id": "...", "is_last_message": true | false }` to the rest of the room.
- If this was the sender's last remaining message in the conversation, the handler delegates to `conversation:pv:delete` with `delete_for: "me"` and returns; the sender receives `conversation:pv:delete:ack` instead.
- Errors: `message:delete:for_me:error` `{ "message": "...", "message_id": "..." }` for not found/no room access, or `message:delete:error` for last-message lookup/update failures.

#### `new_pv_conversation`

Starts a one-to-one conversation and stores the first message. Use a valid user ID from **Members > Search members by username**.

```json
{
  "new_user_id": "665f1c2ab8f1a2c3d4e5f603",
  "message_text": "Hi, let's chat!",
  "track_id": "newpv-1710000000000-1",
  "message_type": "text"
}
```

Optional: `attachment_key`. (`date` is part of the event type but the current handler ignores it.)

- Sender receives `message` `{ "message": "Conversation created", "conversationId": "..." }` and `message:send:ack` `{ "message_id": "...", "track_id": "..." }`.
- If the target user is online: target's socket joins the new room, target receives `new_pv_conversation` `{ "conversation_id": "..." }`, and then `message:receive` with the first message.
- If a PV conversation already exists, the server emits `error` `{ "message": "You already have conversation with this user", "conversation_id": "..." }`.
- Other errors come through `error` `{ "message": "..." }` (invalid type, too long, invalid data, DB failure).

#### `conversation:pv:delete`

Only works for `pv` conversations (groups are rejected). `delete_for` must be `"me"` or `"all"`.

```json
{
  "conversation_id": "665f1c2ab8f1a2c3d4e5f602",
  "delete_for": "me"
}
```

- `"me"`: records `deleted_for.<userId> = now` (the conversation document remains); sender receives `conversation:pv:delete:ack` `{ "message": "Conversation deleted successfully", "conversation_id": "..." }`.
- `"all"`: deletes all messages and the conversation document; sender receives the same ack, other room members receive `conversation:pv:deleted` `{ "conversation_id": "..." }`, then all sockets are removed from the room.
- Errors: `conversation:pv:delete:error` `{ "message": "...", "conversation_id": "..." }`; `message` is `Invalid delete_for parameter value`, `Access denied`, `Couldn't delete conversation`, or a service error message.

### Server-to-client events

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
| `message:deleted` | `{ message_id, conversation_id, is_last_message }` | Room members after delete-for-all; also emitted for delete-for-me in the current implementation. Not sent when the handler delegates to `conversation:pv:delete` |
| `message:delete:ack` | `{ message, message_id }` | Deleter after either delete event on the normal path |
| `message:delete:error` | `{ message, message_id? }` | Delete-for-all failures and last-message/update failures |
| `message:delete:for_me:error` | `{ message, message_id }` | Delete-for-me not found/no room access |
| `new_pv_conversation` | `{ conversation_id }` | Online target when another user starts a PV conversation |
| `conversation:pv:delete:ack` | `{ message, conversation_id }` | Deleter after `conversation:pv:delete`, including when a delete event delegates to it |
| `conversation:pv:deleted` | `{ conversation_id }` | Other room members after delete-for-all (including the delegated path) |
| `conversation:pv:delete:error` | `{ message, conversation_id }` | Invalid `delete_for`, no access, group conversation, or DB failure |
| `seen:error` | `{ message }` or `{ state, message, type }` | Invalid IDs, not in room, or message not found |
| `error` | `{ message, conversation_id?, track_id?, message_id? }` | Validation/backend errors from send/new-PV/etc. |
| `status:online` / `status:offline` | `{ user_id }` | Shared conversation rooms on connect/disconnect |
| `message` | `{ message: "Conversation created", conversationId }` or `{ error: "auth_error", message: "Invalid auth token" }` | New PV created (sender) / auth failure |

### Quick two-user realtime check

1. In tab A, log in as user A via **Auth > Login**. Connect a Socket.IO request with `Cookie: token={{token}}` and listen for `message:send:ack` and `message:receive`.
2. In tab B (a different Postman window, or paste user B's cookie after logging in), connect user B's socket using user B's cookie value in the header.
3. On user A's socket, emit `new_pv_conversation` with `new_user_id` = user B's ID, a `track_id`, `message_type: "text"`, and some `message_text`. User B should see `new_pv_conversation` then `message:receive`; user A should see `message` (conversation created) and `message:send:ack`.
4. Both sockets are now in the new room and can emit `message:send`, `seen`, `message:edit`, and the delete events.
5. If user B connects after A creates the conversation, B is auto-joined on connect. If B connects after A sends and never saw the events, B can fetch history via **Messages > Get conversation messages**.

---

## 6. Background email pipeline

```mermaid
sequenceDiagram
    participant API as Auth controller
    participant P as producers/email.ts
    participant MQ as RabbitMQ email_queue
    participant W as workers/email.ts
    participant FS as Email HTML template
    participant R as Resend

    API->>P: queueMessage(EMAIL_QUEUE, job)
    P->>MQ: assert durable quorum queue + publish persistent job
    MQ->>W: deliver job (prefetch 5)
    W->>FS: render templates/emails/{template}.html
    W->>R: send rendered HTML
    alt Send succeeded
        W->>MQ: ack
    else Send failed
        W->>MQ: nack and requeue
        Note over MQ: after 3 delivery attempts<br/>message routes to email_queue.dlq
    end
```

- Queue: `email_queue`; dead-letter queue: `email_queue.dlq`.
- Queue arguments: quorum queue, delivery limit 3, dead-letter exchange/routing configured.
- Email jobs contain `{ to, subject, template, parameters }`; templates are plain HTML with `{{KEY}}` replacement.
- Email send failures are retried; the API only knows the job was queued successfully, not whether Resend delivered it.

---

## 7. Newcomer reading path

Read in this order to understand the backend quickly:

1. `src/server.ts` and `src/app.ts` — process startup, middleware, route mounts.
2. `src/routes/**` — every HTTP endpoint and its validation rules.
3. `src/controllers/**` — what each endpoint accepts and returns.
4. `src/services/**` — shared business logic and MongoDB/MinIO operations.
5. `src/models/**` — document shapes and indexes.
6. `src/config/websocket.ts`, `src/middlewares/socket.middlewares.ts`, `src/socket/socket.routes.ts`, `src/socket/events/*` — realtime connection, rooms, and chat write operations.
7. `src/producers/email.ts`, `src/workers/email.ts`, `src/providers/email.ts` — async email path.
8. `src/utils/operations.ts`, `src/utils/validate.ts`, `src/types/**` — shared helpers and contracts.

For the importable Postman collection, see [`postman/Odyssey.postman_collection.json`](./postman/Odyssey.postman_collection.json). The original Postman-focused guide remains at [`postman/README.md`](./postman/README.md).

---

## 8. Implementation notes worth knowing

- **Reads over HTTP, chat writes over Socket.IO.** There is no REST endpoint for sending, editing, or deleting messages; those only exist as Socket.IO events.
- **Cookie auth only.** The JWT lives in the `token` cookie; there is no `Authorization: Bearer` support.
- **The `/api/v1` prefix lives in Nginx, not Express.** Route files define `/auth/...`, `/user/...`, etc. Email links are built with `/api/v1` so they work through the public domain.
- **`/members/*` is public today.** Only `/user/*` is behind `validateJWT`.
- **Invalid `/user/*` auth redirects to `/login`** rather than returning a JSON `401`.
- **Group chats are not implemented.** Conversation schema allows `"group"`, but creation/deletion events and conversation-list enrichment only support `"pv"`.
- **Connection access for sockets uses room membership.** Handlers such as `message:send`, `seen`, and delete-for-me check `socket.rooms.has(conversation_id)`. HTTP handlers re-check membership in MongoDB via `checkUserHasAccessToConversation`.
- **New conversations and rooms.** Existing conversations are joined on socket connect. When a new PV is created, the online target socket is explicitly joined; offline users join the room the next time they connect.
- **Online users map stores one socket ID per user.** A second connection for the same account overwrites the map entry.
- **Upload then reference.** Media upload is a normal HTTP request; the resulting `fileKey` is passed as `attachment_key` in the socket message event.
- **Profile pictures vs media files.** Profile pics are stored in the public `profilepics` bucket and served via `/statics/images/<key>`. Chat media is stored in the private `media` bucket and only exposed through time-limited presigned URLs generated after an access check.
- **Delete semantics differ.** Delete-for-all hard-deletes a Message document. Delete-for-me adds the user to `Message.deleted_for` and preserves the document. Deleting a conversation for me records a timestamp in `Conversation.deleted_for`; deleting it for all removes all messages and the conversation document.
- **Limits:** 255-character chat messages, 254-character bio, 5 MB JSON body, 20 MB upload, 300 requests per 10 minutes per IP, message history page size 1–10.
