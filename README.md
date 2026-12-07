# Helix Dev Tool

A tool for comparing BMC Helix ITSM configuration/reference data between two
environments (e.g. Dev vs Prod), plus a light schema browser. It runs three ways
from one codebase:

- **Dev** — `npm run dev`, local web app, no login
- **Desktop app** — Mac/Windows installers, see [Packaging as a desktop app](#packaging-as-a-desktop-app)
- **Hosted site** — Netlify + Firebase (Google sign-in, per-user encrypted connections),
  updated with `git push`. See **[DEPLOY.md](DEPLOY.md)**.

## What it does

- **Connection manager** — save multiple Helix instances, test JWT auth, auto-refresh tokens
- **Gap report** — everything one customer has in a source environment (e.g. Dev) that the target (e.g.
  Prod) doesn't, or has differently, in one run. Works on the hosted site too. See [Gap report](#gap-report).
- **Compare** — two modes:
  - **Data**: diff records on any form between two connections (e.g. `CTM:Support Group`,
    `CTM:People`, `CTM:Company`), matched by a key field. Optional Company filter accepts a
    single name, a comma-separated list (OR'd), or a wildcard with `*` (e.g. `Germania*`).
  - **Schema**: diff a form's *field definitions* between environments instead of its data —
    catches things like a custom field that exists in Dev but hasn't been promoted to Prod.
  - Results render as a table (added/removed/modified rows always visible, no clicking
    required; matched/unchanged records collapse behind a toggle since they're usually the
    bulk of the data and not what you're there to look at).
- **Forms & Fields** — look up a form's field definitions by its exact name (BMC's REST API has no
  "list all forms" call). Columns are built from whatever the server returns.
  - **Form-list import:** the Mid-Tier's own "AR System Object List" screen (`…/arsys/forms`) does list every
    form — with **Show Hidden** ticked, thousands of them. Copy that table once per environment and paste it into
    the import panel; it's stored with the connection and powers typeahead in every form-name box (Forms &
    Fields, Compare). Handles tab-separated rows, one-cell-per-line copies, extra columns, and stray page text.
- **Workflow** *(desktop app / `npm run dev` only)* — browse **Active Links, Filters and Escalations** read-only:
  pick a form to see everything that runs on it, or search any object by name. Each object shows its execute-on
  conditions, a readable "Run If", and every action (Set Fields, Push Fields, Messages, Guides, …) with field
  names resolved. See [Workflow browser](#workflow-browser-active-links--filters--escalations) for setup.
- **Workflow compare** *(desktop only)* — Dev vs Prod for Active Links, Filters and Escalations on one form or a
  name pattern (`HPD:INC:*`): what exists on one side only, and what differs (Run If, actions, forms, properties).
  - **Exclude names** (`zSLMGen:*`, one per line or comma-separated) drops generated or irrelevant objects from
    both sides before comparing; the count of excluded objects is shown. **Export** gives a Markdown report
    (with what changed in every different object) or a CSV.
- **Recent changes** *(desktop only)* — everything changed on an instance since a date (24 h … 90 days or a
  date), newest first, with a per-person tally to filter by, optional form scope, and the object's current
  definition one click away. Markdown report or CSV export.
- **Export definitions (.def / .xml)** *(desktop only)* — the server's own definition export (the format Dev
  Studio's *Export* and `arexport` produce), for one object, everything attached to a form (optionally with the
  form definition), or straight from a compare (objects only on the source side and/or different). Saved to a
  folder you choose together with a **manifest** (source, objects, how many definitions are really in the files,
  and the forms they depend on — with the ones missing on the target called out), or downloaded as one file.
  Large exports are split into files of 500 objects, each importable on its own. Read-only on the server;
  importing stays in your normal BMC process. See [docs/using-with-claude.md](docs/using-with-claude.md) for
  instructions to give a Claude project that needs to read these files.
- **Form layout** *(desktop only)* — a form's views and where every field sits: a wireframe with the form's tab
  pages selectable, a sortable field table (label, ID, type, visibility, tab order, position, container), and a
  **Dev vs Prod** mode that outlines changed / Dev-only / Prod-only fields and lists views missing on one side.
- **Menus** — look up a specific menu's definition by exact name
- **Diagnostics** — probe which forms are reachable via the REST API on a given instance,
  including a custom-probe box for testing your own candidate form names

## Gap report

One run compares a whole customer between two connections, section by section:

| Section | What is compared |
| --- | --- |
| Foundation and configuration | Company, organizations/departments, sites, operational and product categories, assignment, approvals, incident/work order/change/task templates, contracts, notification events, incident/WO/change rules, prioritization, decision trees |
| People | Counts by profile status, distinct people, support staff (by name) |
| Support groups | Groups, members, functional roles, aliases, shifts, on-call |
| SLM and business hours | Service targets that mention the company; the business entity's segments (level, availability, time zone, days, times) |
| Custom fields on shared forms | Fields with ids 536870912–999999999 on WOI:WorkOrder, HPD:Help Desk, the interface forms, AST:BaseElement and others |
| Workflow | Filters, active links and escalations named for the customer **or** attached to the customer's own forms: enabled, order or schedule, number of actions, a hash of the qualification, and the forms each runs on |
| Forms, menus, guides and views | Presence of the customer's forms, menus, guides and the views on shared and custom forms |
| Custom data and Innovation Studio | Record counts on the customer's custom forms; the bundle's record definitions |
| Digital Workplace | Subtenant, catalog services, pages, branding, embedded apps, catalog company and people groups |
| CMDB | CIs by class, dataset, status and deleted flag, plus extra live person CIs with the same name (a sign of repeated people loads) |

A **profile** says which customer to look at on a shared server: the company, name tokens (e.g. `RF, Rock,
CGB`), custom form prefixes (e.g. `NN:CGB`), bundle prefixes (e.g. `com.rock.`), the shared forms whose custom
fields to check, and leave-out patterns (Test IT, UAT, POC …) whose matches are listed as expected rather than as
gaps. Name tokens of three letters or fewer match only as whole tokens with the same case, so `RF` matches
`NN:WOI:RF:x` but not `Perform`.

Results show, per set, what is missing in the target, what differs (field by field), and what exists only in the
target. Download as Markdown or CSV. **Save snapshots** keeps both environments' data as JSON, so a later run can be
compared with **Compare saved snapshots…** without reading the servers again.

How it reads workflow: the `AR System Metadata: filter`, `actlink`, `escalation`, `arschema`, `char_menu`,
`arcontainer`, `vui` and `*_mapping` forms, through the ordinary REST entry API. On the HMS 26.x environments
these answered for an administrator in November 2026 (see the next section for the earlier finding). They
usually need an admin account; without access, those sets show a read error and the rest of the report still
runs. Each section is collected in its own request, so requests stay short; very large customers (tens of
thousands of people or CIs) can still exceed the hosted site's function time limit, in which case run it from the
desktop app.

## Workflow browser (Active Links / Filters / Escalations)

REST can't see workflow (see the next section), but the native AR API can — the same one Developer Studio uses,
reached through BMC's **Helix Client Gateway** (Kaazing) on your own machine. The app drives a small read-only
helper (`workflow-helper/ar-helper.js`) that runs on the JDK's built-in Nashorn engine, so nothing needs compiling.

One-time setup:

1. **The Client Gateway** — the `kwic-config.xml` BMC gave you plus the Kaazing KWIC runtime. It exposes a
   local port per environment (for HMS: `46000` Dev, `47000` QA, `48000` Prod). Put them in a folder that
   holds `conf/kwic-config.xml` and `lib/` — by default `gateway/kwic` next to the app's data folder
   (`~/Library/Application Support/helix-dev-tool/gateway/kwic` on a Mac). The **Workflow** page then has a
   *Client Gateway* panel with **Start gateway / Stop**, the ports it opens, a log, and an option to start it
   when the app opens. The app stops a gateway it started when it quits. If one is already running from a
   terminal the panel says so and leaves it alone. The sidebar shows its state on every page.
2. **Java 8–14** on the machine (Nashorn was removed in Java 15). Point `HELIX_JAVA` at it if it isn't first on `PATH`.
3. **The AR API jars** from your own Developer Studio kit (`arapi*.jar` and its companion jars in the
   `com.bmc.arsys.studio.api_*/lib` folder). They are BMC's, so this repo does not ship them. Open **Workflow →
   Setup** and give it the kit folder (any folder at or above the jars works; it is searched for you) — it is saved
   to `workflow.json` in the app's data directory. For development you can instead set `HELIX_AR_LIB`, which takes
   priority. A 25.4.1 client was verified against a 26.3 server.
4. On the connection, set **AR server host / port** (e.g. `127.0.0.1` / `46000`). The connection's Helix
   username and password are used to log in.

The helper only ever calls `get…`/`getList…` methods — it cannot change anything on the server. It is
desktop/local only: the hosted Netlify site cannot reach a gateway on your computer.

## A REST API limitation worth knowing

BMC's documented REST APIs for Helix ITSM (both the "platform REST API" and the
"simplified REST API") don't expose **Active Links, Filters, or Escalations** at all —
those workflow objects only exist in the classic AR System native-protocol API that
Developer Studio speaks (a different port, not HTTP/REST). This tool can't browse or
compare those objects as a result; comparing workflow customizations between
environments still requires Developer Studio's `.def` export, or `arexportcmd`.

This was tested directly against a Helix 26.x (container-based, now on 26.3) server: the older "AR System Metadata:*"
forms (`arschema`, `field`, `actlink`, `filter`, `escalation`) that some on-prem versions expose as ordinary
records all return "Form does not exist on server", and BMC's own article says that technique doesn't apply to
21.05+ container environments. So there is no REST route to the form list or to workflow objects there.

**Update (Dec 2026):** on the NimbusNow HMS 26.x environments the same forms *did* answer over REST for an
administrator session (filters, active links, escalations, mappings, views), and `GET /api/arsys/v1/form?fields=name`
listed every form. Access appears to depend on the account's permissions rather than the version. The Gap report uses
them and degrades to a per-set read error where they're refused.

Similarly, **Menus** only support lookup by exact known name — there's no bulk-list
endpoint, so unlike entries there's no way to enumerate "all menus" without another
source telling you what to look up.

**Entries on a form** (the `/api/arsys/v1/entry/{formName}` resource) are the one
object type BMC's REST API fully supports for listing/searching/diffing — which is
why Compare is scoped to configuration/reference data rather than workflow objects.

## Requirements

- Node.js 18+
- npm 8+
- A BMC Helix instance with REST API access

## Setup

```bash
# 1. Install all dependencies
npm run install:all

# 2. Start both backend and frontend (dev mode)
npm run dev
```

Then open **http://localhost:5173** in your browser.

The backend runs on port **3001** and the React dev server on **5173**.
Vite proxies all `/api` calls to the backend automatically.

## First steps

1. Click **Connections** in the sidebar, add your Dev and Prod instances, and **Test auth** on each
2. Go to **Compare**, pick Dev on the left and Prod on the right
3. Enter a form name (e.g. `CTM:Support Group`) and the field that uniquely identifies each record (e.g. `Support Group Name`)
4. **Run compare** — click a "modified" row to see which fields differ

If you're not sure of a form's exact name/fields, check **Forms & Fields** or run
**Diagnostics** first.

## Project structure

```
helix-dev-tool/
├── electron/              # Electron main process (packaged desktop app entry point)
│   └── main.js
├── netlify/functions/api.js   # Hosted entry point: wraps the Express app as a Netlify Function
├── netlify.toml · firebase.json · firestore.rules   # Hosted deploy config
├── server/               # Express backend
│   ├── app.js            # createApp() — shared by local, Electron, and Netlify
│   ├── index.js          # Local/desktop entry point — also serves client/dist
│   ├── config.js         # local vs hosted mode, allowlist
│   ├── middleware/       # auth (Firebase ID token + allowlist), error handler
│   ├── test/             # `npm test` (node:test, no extra dependencies)
│   ├── routes/
│   │   ├── connections.js  # Connection CRUD
│   │   ├── helix.js        # Forms/Fields/Menus + diagnostic probe
│   │   └── compare.js      # Entry-diff endpoint
│   ├── lib/
│   │   ├── connectionStore.js  # picks the store for the mode:
│   │   ├── stores/fileStore.js       #   local: lowdb JSON (path via HELIX_DATA_DIR)
│   │   ├── stores/firestoreStore.js  #   hosted: Firestore, per user, passwords encrypted
│   │   ├── crypto.js · urlGuard.js · firebaseAdmin.js
│   │   ├── helixClient.js      # JWT auth + REST calls
│   │   └── diff.js             # Generic key-based + deep diff
│   └── data/
│       └── connections.json    # Stored connections in dev mode (gitignore this!)
├── client/               # React frontend (Vite)
│   └── src/
│       ├── pages/          # Route pages
│       ├── components/     # Shared components
│       └── lib/            # API client + Zustand store
└── package.json          # Workspace root + Electron/electron-builder config
```

## Packaging as a desktop app

The app packages into a real installable desktop app (Electron) — a single
process embeds the Express server and serves the built React app, so end
users don't need Node.js, npm, or a terminal at all.

```bash
# One-time: install electron/electron-builder (already covered by install:all)
npm run install:all

# Build installers (runs the production client build first)
npm run dist:mac    # → release/Helix Dev Tool-<version>-arm64.dmg and -x64.dmg
npm run dist:win    # → release/Helix Dev Tool Setup <version>-x64.exe and -arm64.exe
npm run dist        # both platforms
```

You can also run `npm run electron` to launch the packaged-style app locally
(builds the client, then opens it in an Electron window) without producing
an installer — useful for a quick sanity check before a full `dist` build.

**Where user data lives once packaged:** each person's saved connections
(including passwords, stored in plaintext — same as in dev mode) live in the
OS-standard per-user app data directory, *not* inside the app bundle, so they
survive reinstalls/updates:
- macOS: `~/Library/Application Support/helix-dev-tool/data/connections.json`
- Windows: `%APPDATA%\helix-dev-tool\data\connections.json`

**Code signing:** these builds are unsigned (no Apple Developer ID / Windows
code-signing cert configured). Recipients will see a one-time OS warning on
first launch:
- macOS: right-click the app → **Open** (bypasses the "unidentified developer" Gatekeeper block)
- Windows: click **More info** → **Run anyway** on the SmartScreen prompt

If you get real signing certificates later, wire them in via `CSC_LINK`/
`CSC_KEY_PASSWORD` (Mac) and `WIN_CSC_LINK`/`WIN_CSC_KEY_PASSWORD` (Windows)
env vars — electron-builder picks these up automatically, no config changes needed.

**Build platform note:** Mac installers were built and fully verified
end-to-end (launch, embedded server, connection CRUD, packaged data path) on
Apple Silicon. The Windows `.exe` installers were cross-built successfully
from macOS (electron-builder auto-downloads Wine for this), but haven't been
run on an actual Windows machine — the packaging pipeline is identical and
platform-agnostic (pure Node.js/Electron, no native code), so it should work,
but if something's off on first real Windows test, check `electron/main.js`
and the NSIS output in `release/win-unpacked/` first.

## Notes on SSL

If your Helix instance uses a self-signed certificate, enable **Ignore SSL** when adding the connection.
The backend uses Node's `https.Agent({ rejectUnauthorized: false })` for those connections only.

## Saved passwords

Saved Helix passwords are **encrypted**, never written in the clear:

- **Desktop app:** sealed with the operating system's credential store (Electron `safeStorage`: macOS
  Keychain, Windows DPAPI). The key is not in the data folder, so a copied, synced or backed-up
  `connections.json` is useless on its own. On macOS, an unsigned app that is rebuilt can make the Keychain ask
  once for permission to use its item — choose *Always Allow*.
- **`npm run dev`:** there is no OS store, so AES-256-GCM with a random key in `.secret-key` (mode 0600) beside
  the data is used. That keeps passwords out of a plaintext file that gets synced or pasted into a bug report; it
  does **not** protect against another process running as the same user.
- **Upgrading:** a file written by an older version (plaintext) is converted the first time it is loaded. Each
  password is re-opened to verify before its plaintext is dropped. After that an older build cannot read the
  file, so don't switch back.
- **If a password can't be decrypted** (the data folder was copied to another computer, the credential store
  was reset) the connection shows a lock notice and asks for the password again; nothing is sent empty.
- The hosted site is unchanged: server-side AES-256-GCM, key in an environment variable.

## Roadmap

- [x] Read-only workflow browser (Active Links / Filters / Escalations) via the native AR API
- [ ] Dev vs Prod **workflow** compare (same engine as data compare, over workflow definitions)
- [ ] Guarded workflow edits (Dev-only by default, backup + diff before any write)
- [ ] Surface hidden-form count mismatch: `getListForm` returns 6,389 where the Mid-Tier object list shows 6,576
- [ ] Saved compare presets (form name + key field) per connection pair
- [ ] Custom app icon (currently the default Electron icon) and code signing for a warning-free install
- [ ] Encrypt stored connection passwords via Electron's `safeStorage` API instead of plaintext
