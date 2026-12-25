--- CONTRACT SUMMARY (JivanOS external intake v1, TRANSPORT C = URL HANDOFF, one-way) ---

Handoff URL: https://<jivanos-origin>/?create=<base64url(UTF-8 JSON)>&returnUrl=<percent-encoded url>. Encoding: UTF-8 JSON, base64 with + -> -, / -> _, trailing = stripped. Max query string length 4096 chars (else JivanOS rejects with URL_TOO_LONG). JivanOS shows a confirm sheet ("Add task from <app>?") and the user taps Add. There is NO status feedback and NO task id returned.

Payload (v:1): { v:1, idempotencyKey (1..320 chars, [a-zA-Z0-9._:@/-]+; same key updates the existing item), title (1..200, plain text), notes? (<=5000, plain), due? { date? "YYYY-MM-DD" (default today), time? "HH:mm", start? "HH:mm", end? "HH:mm" (end requires start and end > start), isAllDay? boolean }, priority? ("high"|"medium"|"low"|"P1".."P4"), quadrant? ("urgent_important"|"not_urgent_important"|"urgent_not_important"|"not_urgent_not_important"|"neither"), reminders? { type: "none"|"notification"|"alarm", timing: "on_time"|"5m"|"10m"|"15m"|"30m"|"1h"|"1d" }, checklist? (string[], max 50 items, each <=300 chars, plain), source (required) }.

source: { v:1, app (1..48, [a-z0-9._-]+), kind (1..32, [a-z0-9._-]+), refId (1..128, [a-zA-Z0-9._:@/-]+), subRefId? (1..128, same charset), title (1..160, plain text), url (<=1024; https:, http: or a custom scheme like jivanlekh://; no javascript:, data:, file:, blob:, credentials) }.

Plain text means: no HTML tags, no <script>, no control characters (newlines and tabs allowed only in notes).

Task vs Event rule: due.start AND due.end present = EVENT (priority applies); otherwise = TASK (quadrant applies).

returnUrl allow-list in JivanOS: https://jivanlekh.app, https://www.jivanlekh.app, https://jivanlekh.web.app, https://jivanlekh.firebaseapp.com, http://localhost:3001, :5173, :5174, and the scheme jivanlekh://. (https://localhost, the Capacitor origin, is NOT allowed.)

Open an item in JivanOS by key (added in JivanOS N+19): https://<jivanos-origin>/?open=source:<percent-encoded idempotencyKey>

Error codes: UNSUPPORTED_VERSION, INVALID_PAYLOAD, MISSING_TITLE, INVALID_SOURCE, INVALID_URL, INVALID_RETURN_URL, INVALID_IDEMPOTENCY_KEY, INVALID_DUE, INVALID_CHECKLIST, UNSAFE_CONTENT, URL_TOO_LONG, MALFORMED_ENCODING, NOT_FOUND.

Versioning: always send v:1.

--- END CONTRACT SUMMARY ---
