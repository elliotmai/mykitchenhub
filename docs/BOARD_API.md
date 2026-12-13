# The `board` API (Fridge Board)

A small, token-protected HTTP API over **one** cook's kitchen, for
[Fridge Board](#who-calls-it) — a kitchen kiosk that calls it server to server
from a Netlify function. It returns this week's meals, the recipes for them as
step-by-step cards, the shopping list exactly as KitchenHub shows it, and the
food about to go off; it can add a shopping item and tick one off.

| | |
| --- | --- |
| **Function** | `netlify/functions/board.mjs` on the KitchenHub Netlify site |
| **URL** | `https://kitchen.flyingdoublemranch.com/api/board` |
| **Code** | `functions/src/board/` (`board.js` answers; `netlify/lib/kitchenAuth.mjs` says who is calling) |
| **Tokens** | **Settings → Connected apps** in the app (`functions/src/apiTokens/`, stored in Hive's `core.api_tokens`, app `kitchenhub`) |

> **Moved, November 2026.** KitchenHub left Firebase for Hive's Supabase
> project. The old `us-central1-mykitchenhub-db665.cloudfunctions.net/board`
> address and the token sections below that mention `apiTokens/{hash}`,
> `apiTokenHash` and `make-api-token.mjs` describe the Firebase version, kept
> for the record. Tokens made there were carried into `core.api_tokens` and
> keep working.

It runs with Supabase's service role, so **row-level security does not
apply**: the caller's household is worked out from their own token or pass,
and every read and write is in that household's kitchen. Nothing in a request
can name another household or person.

There are no CORS headers on purpose: nothing calls this from a browser, and a
token that never sits in a web page cannot leak from one.

---

## From Hive, as a person

Hive (the household's home-screen app, in the Fridge-Board repo) doesn't need a
token. It sends `Authorization: Hive <pass>`: a JWT signed with Ed25519 by
Hive's server, made for KitchenHub only (`aud: "kitchenhub"`), good for two
minutes, carrying an email Hive has confirmed. The function checks it with
Hive's public key (`functions/src/board/hivePass.js`, not secret) and acts as
the Hive account the pass names (its confirmed email must match), in that
person's household. Anything wrong with the pass is the same `401` as a bad
token.

## Setting up a token

1. In KitchenHub, **Settings → Connected apps → Connect an app**. Name it
   ("Fridge Board") and press **Connect**.

2. The token (`khapp_` + 32 random bytes, base64url) is shown **once**. Copy it
   straight into the Fridge Board Netlify environment (or a password manager)
   and press **Done**. It is generated on the server and stored nowhere — only
   its SHA-256 hash is kept, as the document id of `apiTokens/{hash}` with the
   owner's `uid`, the label, `createdAt`, `lastUsedAt` and `revokedAt`.

3. Optional: add a string field `timezone` to your `users/{uid}` document with
   an IANA name such as `America/Chicago`. It decides what "today" means for
   the meals, the expiry countdown and today's cart. Without it — or with a
   name the runtime does not recognize — the API uses `America/Chicago`.

The screen lists each connected app with when it was last used. **To revoke**,
press **Revoke** beside it and confirm; the next request with that token is a
401. A cook can have up to 20 active tokens.

The screen is backed by three callables — `listApiTokens`, `createApiToken`
`{ label }` and `revokeApiToken` `{ id }` — which act only on the signed-in
caller. The browser never sees a hash: each token's `id` is the first 12 hex
characters of it, and revoke matches that against the caller's own tokens.
`firestore.rules` denies every client read and write on `apiTokens/**`.

### How a request is authenticated

The API hashes the bearer token and looks, in order, at:

1. **`apiTokens/{hash}`** — one `get`. A revoked token is refused; a good one
   resolves to its `uid` and has `lastUsedAt` stamped (best-effort: a failed
   stamp never fails the request).
2. **Legacy fields on the user document** — the array `apiTokenHashes` or the
   string `apiTokenHash`, set by hand from `node functions/scripts/make-api-token.mjs`.
   These still work, so tokens made before the screen keep working, but new
   tokens should come from Connected apps. To revoke one, delete its array
   entry (or the field) in the Firebase console. If the same hash ends up on
   two user documents, the API refuses it rather than guess which kitchen was
   meant.

The app cannot write the legacy fields either: `firestore.rules` refuses any
client create or update that adds, changes or removes `apiTokenHash` /
`apiTokenHashes`, so a borrowed browser session cannot mint itself standing API
access outside the Connected apps screen — which needs the cook signed in.

## Deploying

```bash
cd functions && npm ci
firebase deploy --only functions:board --project mykitchenhub-db665
```

A push to `main` touching `functions/**` also deploys every function
automatically (`.github/workflows/deploy-functions.yml`), including the three
Connected apps callables. The rules that protect `apiTokens/**` and the legacy
token fields deploy separately, with the **Deploy Firestore rules
and indexes** workflow button or `firebase deploy --only firestore:rules`.

---

## Requests

Every request carries `Authorization: Bearer <token>` (or, from Hive, `Authorization: Hive <pass>`; see above). Bodies are JSON
(`Content-Type: application/json`). Every error is JSON `{ "error": "…" }`:

| Status | Meaning |
| --- | --- |
| 400 | The body is wrong, or the line cannot be ticked (see below) |
| 401 | No token, a malformed or short one, an unknown or revoked one, or one on two users |
| 404 | Unknown route, or an unknown shopping item id |
| 500 | Something failed inside; the detail is in the function logs, never the response |

Authentication happens before routing, so an unauthenticated caller gets 401
for every path.

### `GET /` — the board

```json
{
  "today": "2026-11-17",
  "meals": [
    { "date": "2026-11-17", "type": "Dinner", "name": "Chili", "recipeId": "r-chili", "status": "planned" }
  ],
  "recipes": {
    "r-chili": {
      "name": "Chili",
      "sub": null,
      "time": "1 hr",
      "serves": 4,
      "cal": null,
      "ingredients": ["1 lb lean ground beef"],
      "steps": [
        { "title": "Step 1", "text": ["Brown the beef."], "uses": [] },
        { "title": "Step 2", "text": ["Add the beans and simmer for 45 minutes."], "uses": [], "timer": 45 }
      ]
    }
  },
  "expiring": [{ "name": "Spinach", "days": 0 }],
  "shopping": [
    { "id": "meal:ground beef|lb", "name": "ground beef", "qty": "1 lb", "section": "Meat & Seafood", "why": "Chili", "bought": false },
    { "id": "item:3fK9…", "name": "Batteries", "qty": "4 pack", "section": "Other", "why": null, "bought": false }
  ]
}
```

- **`today`** — the date on the cook's clock (see `timezone` above).
- **`meals`** — `users/{uid}/mealPlanEntries` dated today through today + 6,
  ordered by date and then breakfast, lunch, dinner, snack. `type` is the
  stored `mealType` capitalized, `name` is the entry's `recipeName`, `recipeId`
  is null for a free-text meal. Cooked and skipped meals are included with
  their status.
- **`recipes`** — one card per `recipes/{id}` those meals reference. A meal
  whose recipe has been deleted keeps its `recipeId` but has no card. How a
  card is read off the stored recipe:

  | Card field | From |
  | --- | --- |
  | `name` | `name` (the meal's `recipeName` if the recipe has none) |
  | `sub` | first line of `description` (Markdown and pasted imports), else null |
  | `time` | `prepTime + cookTime`, as the recipe page shows it: `"35 min"`, `"1 hr 10 min"`; null when neither is recorded |
  | `serves` | `servings` |
  | `cal` | `nutrition.calories` (`"780 kcal"` → 780) or a numeric `calories`; null when absent |
  | `ingredients` | each ingredient's printed `text` when the importer kept it, else `quantity unit name` — `"10 oz ground beef"`, `"1/2 lime"` |
  | `steps` | `instructions` — see below |

  KitchenHub stores `instructions` as an array of plain strings, one per step
  (older legacy imports: one blob of text). Each becomes a card:
  - **`title`** — the importer's `"Heading: step"` prefix when there is one
    (a short phrase of up to five words, no digits), else `"Step N"`.
  - **`text`** — the step's lines as paragraphs, with any `"Step 3:"` / `"3."`
    numbering the source wrote removed.
  - **`uses`** — always `[]` today: no writer stores which ingredients a step
    uses.
  - **`timer`** — minutes, when the step states a duration: `"15 minutes"` →
    15, `"10–12 min"` → 10 (the lower bound), `"1 hour"` → 60. Omitted when the
    step names none. Seconds are ignored.
  - A blob is split on its own numbering (`"1. … 2. …"`), else on line breaks,
    else — one long paragraph — into pairs of sentences.
  - The importer's "No steps were saved…" placeholder is dropped.
- **`expiring`** — inventory with an expiry within five days, soonest first,
  exactly the set the Waste Alerts page and KitchenHub's own kiosk show.
  `days` is whole calendar days in the cook's timezone: 0 is today, and food
  already past its date is included with a **negative** number, as it is in
  the app.
- **`shopping`** — what KitchenHub's kiosk shows as still to buy: the typed
  items (`users/{uid}/shoppingItems`, status `pending`) combined with the lines
  the week's meals need that the kitchen does not cover, by the same
  `buildShoppingList` / `combineShoppingList` the app runs. As in the app:
  - The week is the **Monday-to-Sunday week containing today** — the week the
    meal plan page opens on — not the seven rolling days `meals` covers. A
    planned meal earlier this week still counts; next Monday's does not yet.
  - The same food in two units is two lines; it is never summed.
  - A typed item and a derived line with the same name are one errand: the
    typed row wins.
  - `section` is the aisle (`src/config/storeSections.js`), and the list is in
    aisle order: Produce, Bakery, Meat & Seafood, Dairy & Eggs, Frozen, Pantry,
    Drinks, Other.
  - `why` is the recipe name(s) a derived line is for (`"Chili"`,
    `"Pasta, Soup"`); null for typed items.
  - `qty` is the app's amount label: `"1 lb"`, `"4 pack"`, or `""` for one of
    something unmeasured.
  - After the outstanding lines come typed items **ticked off today** (by
    `boughtAt`, in the cook's timezone) and meal lines ticked off this week,
    with `bought: true`, so the kiosk can show the cart.
  - Names and amounts are standardized as in the app: prep notes stripped
    ("Carrots, peeled and chopped" → "Carrots"), volumes and weights summed
    across units in the largest unit any recipe used, fractions not decimals
    (`"⅓ cup"`, `"2¼ lb"`).

  Ids: `item:<shoppingItems doc id>` for a typed item;
  `meal:<normalized name>` or `meal:<normalized name>|<unit>` for a derived
  line. URL-encode an id when it goes into a path.

### `POST /shopping` — add an item

```json
{ "name": "Oat milk", "section": "Dairy & Eggs" }
```

Creates a `shoppingItems` document exactly as the app's add box does: name
trimmed, `normalized` lowercased, quantity 1, empty unit and notes, status
`pending`, source `manual`, `boughtAt` null, `createdAt` the server time.
`name` is required, non-blank, at most 200 characters.

`section` is accepted and **ignored**. KitchenHub files every line by its name
and stores no aisle, so a stored section would be one the app never shows. The
response says where the item actually went:

```json
{ "item": { "id": "item:3fK9…", "name": "Oat milk", "qty": "", "section": "Dairy & Eggs", "why": null, "bought": false } }
```

An optional `key` (8 to 40 letters, digits, `_` or `-`) makes a retry safe:
the same key is always the same item, so sending it twice adds it once.
Hive's chatbot sends one with every item.

### `POST /shopping/{id}` — tick off, or put back

```json
{ "bought": true }
```

- **`item:…`** — does what the row's checkbox does in the app: `bought: true`
  sets `status: "bought"` and stamps `boughtAt`; `false` sets it back to
  `pending` and clears `boughtAt`. Returns `{ "ok": true }`. 404 if there is
  no such item for this cook.
- **`meal:…`** — does what the row's checkbox does in the app: `bought: true`
  adds the line's key to `boughtKeys` on the week's `mealPlans` document
  (creating a minimal one if the week has none), `false` removes it. Returns
  `{ "ok": true }`. A ticked meal line then appears after the outstanding lines
  with `bought: true`, alongside typed items ticked off today. An id that is
  not on the board's current list — including a line the kitchen already
  covers, or one a typed item of the same name stands in for — is a 404.

`bought` must be a boolean, or the request is a 400.

---

### `POST /recipe-page` — read a recipe page or a reel

Body `{ "url": "https://…" }`. Answers `{ recipe, title, caption, imageUrl, pageUrl }`:
`recipe` is the page's schema.org Recipe (name, ingredients, instructions,
servings, prepTime, cookTime, tags, description) or `null`; for a reel, a
TikTok or a post with none, `caption` is its og:description, where the
recipe usually is. Hive's chatbot reads it and writes the recipe out as
Markdown for `POST /recipes`. 422 when the page can't be loaded.

### `POST /recipes` — add a recipe

Body `{ "markdown": "# Name …", "key"?: "…", "imageUrl"?: "https://…", "dryRun"?: true }`.
`markdown` is one recipe in the app's import format (`RECIPE_FORMAT_PROMPT` in
`src/utils/recipeImport.js`), parsed and built exactly as a paste in Import
is. With `dryRun` nothing is saved: the answer is `{ recipe, duplicateOf? }`,
the document it would save and a recipe already in the library with the
same name. Without it the recipe goes into the caller's household library
and the answer is `{ id, name, created }`. `key` (8 to 40 letters, digits,
`_` or `-`) makes a retry safe: the same key is always the same recipe id,
and a second save leaves the first alone (`created: false`). 400 with the
reason when the Markdown has no name or no ingredients.

## Who calls it

Fridge Board's Netlify function, with the token in its environment. Keep the
token server-side: it grants read access to the whole kitchen and write access
to the shopping list.

### Meal plan and removing items (Hive's chatbot)

`netlify/lib/boardMeals.mjs`, same authentication as above:

- **`POST /meals`** `{ date, mealType?, recipeId?, recipeName?, servings?, notes?, key, dryRun? }`
  plans a meal exactly as the Schedule sheet does, with the shopping it needs
  (`usesIngredients`, scaled to the servings), so the week's list picks it up.
  `recipeId` takes the name and shopping from the library recipe; without it,
  `recipeName` is a free-text meal. The saved id is `hive_<key>`, so a retry
  adds nothing. `dryRun` answers with the meal it would save.
- **`POST /meals/{id}`** `{ date?, mealType?, servings?, notes?, status? }`
  moves, resizes or retypes a meal, or marks it `cooked`, `skipped` or
  `planned`. A new serving count rescales its shopping. Answers `{ meal, before }`.
- **`DELETE /meals/{id}`** takes a meal off the plan; `{ removed }` is what it was.
- **`DELETE /shopping/item:{id}`** deletes a typed item; meal lines go with
  their meal, or are ticked off.

### Putting a shop away from a receipt (Hive's chatbot)

`netlify/lib/boardInventory.mjs`, same authentication as above:

- **`POST /inventory`** `{ items: [{ name, quantity?, unit?, price?, itemId?, location?, receipt? }], store?, key, dryRun?, shoppingIds? }`
  adds a shop to the kitchen the way the shopping list's cart does
  (`src/utils/putAway.js`): food the kitchen already keeps is topped up where
  it lives as a new batch, a staple that matches by name or `alsoCovers` gets
  the purchase without an expiry, and anything else becomes a new item in the
  default storage it keeps best in. `itemId` picks the item to top up;
  `location` (a label or fridge, freezer, pantry) says where a new item goes.
  Pending typed shopping items for the same food are ticked off as bought
  (only `shoppingIds`, when given). `dryRun` answers `{ lines, shopping }` with
  what each line would do; a retry with the same `key` adds nothing again.

### Taking food out of the kitchen (Hive's chatbot)

`netlify/lib/boardInventoryRemove.mjs`, same authentication as above:

- **`POST /inventory/remove`** `{ items: [{ itemId, remove?, take?, setTo? }], reason?, key, dryRun? }`
  does one thing per item: `remove: true` deletes it, `take: n` takes n off,
  `setTo: n` sets the amount (the Amount button). A lower amount comes off the
  soonest-expiring batch first. An item that reaches 0 is deleted, except a
  staple, which stays at 0. `reason` (composted, spoiled, used up) is kept on
  the item's `removals` log. `dryRun` answers `{ lines }` with what each would
  do; a retry with the same `key` changes nothing twice.
