# FlowForge Studio

Build workflows with public GitHub data, CSV files or JSON records. Run them in the editor or call the API from another program. The starter example helps a student sort internship listings by monthly stipend. It uses synthetic listings, so you can run it immediately.

[Open the live demo](https://flowforge-studio-om.vercel.app/)

## Try it in one minute

1. Click **Run workflow**. The included eight listings split into five in **Shortlist** and three in **Review later**.
2. Select **Stipend filter** and change **Value** from `15000` to `20000`. Run again. Two listings now meet the threshold.
3. Choose an output tab and click **Export CSV**. The **Run log** lists input and routed row counts for each step.
4. Open **Templates** to try stock monitoring or support triage. Switching templates replaces the current draft. Undo works in the same tab before a refresh.

You can also start a new workflow in Templates. Upload a CSV with a header row, add a node, and connect the output port to an input port. On a phone, tap the two ports in order. Click a wire and choose **Insert** to add a single-path action, or **Disconnect** to remove the wire. Use the fit button to bring the entire graph into view.

## Try a real workflow

**Templates → GitHub changelog** opens with two synthetic records. Select the first node, enter a public repository as `owner/repository`, then click **Load public data**. Click **Run workflow** to refresh the commits, keep the latest ten, shorten the date and build a change note. Download JSON from the result tab. Never enter a token. Loading a workflow file alone makes no GitHub request.

**Templates → City sales report** starts with eight synthetic orders. Filter keeps six paid orders. Calculate multiplies units by price, Summarize groups revenue by city, Sort ranks the results and Markdown report exports a table. Expect Pune 2,600, Mumbai 2,250 and Kolhapur 1,250. [Run the API example](https://flowforge-studio-om.vercel.app/api/run?example=sales).

Open **Add node** to search 30 node types or browse a category. Choosing a new input replaces the single source and clears the active dataset. Undo restores the prior draft. Recheck column selections after changing the source. Click an action to edit its settings. Compose text accepts placeholders like `{{City}} earned {{Revenue}}`. Templates include workflow rules and public repository names, so review exported files before sharing.

### Send JSON from another app

Export the City sales report as `sales.flowforge.json`. This Node.js example posts the rules and new data together. The stateless endpoint does not store a webhook, run a background listener, read saved accounts or contact GitHub. Use non-sensitive data.

```js
import { readFile } from 'node:fs/promises'
const workflow = JSON.parse(await readFile('sales.flowforge.json', 'utf8'))
const records = [{ City: 'Pune', Status: 'Paid', Units: 3, Price: '₹450' }]
const response = await fetch('https://flowforge-studio-om.vercel.app/api/run', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ workflow, records }),
})
const data = await response.json()
if (!response.ok) throw Error(data.error)
console.log(data.results[0].records) // [{ City: 'Pune', Revenue: '1350' }]
```

## Assign a queue to each ticket

Open **Templates → Ticket dispatch** and run the workflow. Switch sends three billing requests to Payments, three account requests to Access and two other requests to General. Each Transform sets the Queue column. Merge preserves ticket order from Q-101 to Q-108. Change the second case to Shipping and rerun to see the queues change.

Try the [same example through the API](https://flowforge-studio-om.vercel.app/api/run?example=dispatch). Its response contains a replayable request and the result. Earlier workflow JSON still imports. Larger graphs use the same upload and storage limits.

## Keep versions and review runs

Open **My workspace** from the header or the panel icon in the navigation bar. **Save snapshot** keeps a separate version of the editor, including unfinished branches. Change a rule, save again, then search by name and reopen an earlier version. Undo reverses a restore. You can keep 40 versions and remove individual ones with confirmation.

**Run history** shows the last 30 attempts, newest first. It counts successful runs and input rows for that window. Clearing history leaves snapshots intact. Guests use this browser's storage. Anyone using the same browser profile can see guest data. Use **Templates → Export workflow** for an independent backup.

Snapshots contain the workflow name, node layout, rules and field names. Run summaries contain a name, timestamp, trigger, row count and success flag. Neither includes imported CSV rows or output rows. Reconnect or reload the source when restoring a custom workflow.

## Schedule a workflow in this tab

Click the alarm clock, select **In 10 seconds**, then **Start schedule**. Watch the output and open **Run history** to see the scheduled entry. Choose a local date and time for a later run. Repeat options are 15 minutes, 1 hour and 24 hours. The alarm icon turns green when armed. Open it again to replace or cancel the schedule.

In-tab runs use the same engine as the API in browser memory. Connected GitHub inputs fetch a fresh public page at each run. Requests use the browser without credentials and are subject to [GitHub rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Reconnect after reloading. A fetch error stops a repeating schedule. Daily cloud only processes the opted-in fixed copy. Only the summary syncs for signed-in users. Keep the editor tab open. Editing, switching accounts, reloading, closing or replacing the CSV cancels the schedule. A suspended tab may run late. Missed intervals collapse into one run. A workflow error stops repetition. This timer does not run on a server while your device is off.

## Run daily with the browser closed

Sign in, open the alarm clock and select **Daily cloud**. Test the current workflow first. Check the consent box to store a fixed private copy of the rules and input, then select **Enable daily run**. One daily schedule fits each account. The stored JSON limit is 192 KiB, including keys, separators and workflow data. Use non-sensitive inputs.

The daily worker has one [Vercel Hobby window](https://vercel.com/docs/cron-jobs/usage-and-pricing) from 21:30 through 22:29 IST (16:00 UTC hour). The exact start minute varies. It runs a fixed input even after sign-out. The job neither rereads a file on your device nor follows later edits. Open **Daily cloud** for the last output counts, or **Run history** for the status. Processed rows are discarded. **Stop daily run** removes the stored input after confirmation. Stopping does not remove prior summaries. A run in progress may finish processing.

To keep work bounded, this installation accepts up to 20 active schedules. The runner claims up to four at a time. Duplicate or simultaneous requests skip jobs already claimed on that India date. If a worker stops after a claim, the UI can show a claim without a result. The next attempt is the following day.

## Search a result

Open **Search rows** on an input or output tab. Search checks all columns across every page and keeps the original row numbers for that tab. The output toolbar exports just the matches while a query is active. Escape clears the search. Node counts and the underlying workflow stay unchanged.

## Move a workflow between devices

Open **Templates → Export workflow** to save a versioned JSON file, including unfinished branches. On another device, use **Templates → Import workflow**. Sample workflows reopen with synthetic data. Reopen your CSV or JSON separately, or reconnect the public GitHub source.

The file includes field names, rule values, node names and positions. Review those before sharing. It excludes imported rows, results and history. Invalid imports leave the draft intact. Undo can reverse a successful import during the current session.

## What runs where

- **Editor** — React, TypeScript, React Flow, Tailwind CSS and Vite. All fonts and icons ship with the app. The guest editor autosaves one draft. Snapshots are explicit saves.
- **Execution** — Express handles `POST /api/run` on Node.js 24. Vite mounts the same handler for development and preview. Vercel hosts it as a function. Guest mode needs no separate machine, database credentials or external service.
- **Engine** — `engine/flow.mjs` accepts a directed acyclic graph. A row travels down just one path at each split, so fan-out cannot multiply the dataset. Run order and per-port counts come from the server. The engine does not run user-supplied code or contact external services.
- **Data** — Files are parsed in the browser. Run sends the parsed rows and rules to the API. Manual runs do not store the input. The separate daily cloud option saves rows in a private table only with explicit consent. Responses use `no-store`. Closing or refreshing clears imported rows, results and undo history. Snapshots and run summaries persist. Reopen the CSV to reuse the draft. Use non-sensitive data on the public demo.

## Node behavior

| Node | Behavior |
| --- | --- |
| CSV input | UTF-8, up to 300 KB, 2,000 data rows, 40 unique named columns. |
| Condition | Yes and No must both connect. Numeric rules accept plain numbers and rupee amounts. Blank or nonnumeric cells follow No for numeric rules. Text comparisons ignore case and surrounding spaces. |
| ML split | Learns a High and Low group from a numeric column. In workflow JSON, High uses the yes port and Low uses no. |
| Find outliers | Uses the distance to the third nearest numeric value to flag isolated rows for review. |
| Trim spaces | Removes leading and trailing whitespace in every column. |
| Deduplicate | Retains the first row for each normalized key. Blank keys are preserved. |
| Switch | Send exact matches to Case 1 or Case 2. All remaining rows go to Other. Comparisons ignore case and surrounding spaces. |
| Transform | Set, uppercase or lowercase a column on one path. |
| Merge | Combine branches with identical headers in original input order. Sort after Merge to override this order. |
| CSV output | Collects the resulting rows. CSV exports include headers and guard against spreadsheet formula prefixes. |
| GitHub commits, GitHub issues, GitHub releases | Select a public repository. Read the first 30 results from the corresponding GitHub endpoint. Issues exclude pull requests from that page. Commits use the first line and a short SHA. |
| JSON input | Flat array of 1–2,000 objects up to 300 KB. Values become strings. Missing and null fields become blank. |
| Filter | Keep matches on one path. Conditions support text and rupee amounts. |
| Validate | Route by required field, email shape, number or ISO date. Email shape does not verify delivery. |
| Find duplicates | Yes collects repeated nonblank keys. No keeps first occurrences and blanks. |
| Sort, Limit | Order text or numbers, then choose the first or last N rows. |
| Fill blanks, Find and replace | Supply defaults or perform a literal replacement. |
| Mask values | Hide a field, keep four trailing characters or show an email domain. The original still reaches the API on manual runs. |
| Date bucket | Keep the written year, month or date of an ISO value. |
| Calculate | Add, subtract, multiply or divide numeric fields using floating point arithmetic. Division by zero stops the run. |
| Compose text | Insert fields into a new text column without executing code. |
| Summarize | Group trimmed, case-sensitive keys and calculate count, sum, average, minimum or maximum. |
| Rename column, Remove column | Change the headers available to later steps. Names must stay distinct. |
| JSON output, Markdown report | Download records or an escaped Markdown table using the result columns. |

Workflows have one input and support up to 100 nodes and 160 connections. Each output port takes one wire. Only Merge accepts multiple incoming wires. Every path must reach an output. The same engine handles manual, in-tab and daily cloud runs. Only the browser fetches public GitHub data. The API limits the full JSON request to 768 KiB.

## Learn a split from your CSV

Choose **Templates → Delivery time clusters → Run workflow**. The **ML split** node groups the eight sample deliveries by minutes. Open **Run log** to see three longer trips (39–47 minutes) and five shorter ones (11–17 minutes). The editor and run log show the observed boundaries for this batch.

To use your own data, add **ML split**, choose a numeric column and connect both High and Low. The engine fits one-dimensional k-means with two clusters on every run. It sorts the numbers and evaluates each distinct split using cumulative squared errors from both ends. It preserves equal values together and returns the original rows in input order. Fitting takes O(n log n) time and O(n) space. There is no model download, training data store or external AI API.

An empty branch passes through. A nonempty batch needs two distinct numeric values and no blank or invalid cells. Rupee amounts work too. Extreme values can shift the groups. For a fixed business cutoff use **Condition** instead.

### Try the API

[Open the delivery example as JSON](https://flowforge-studio-om.vercel.app/api/run?example=delivery). This read-only example runs the engine on synthetic data. Its `request` object is a complete input for `POST /api/run`. The `response` contains the execution trace, observed bands and output rows. To reproduce it with curl and jq, run the following commands.

```sh
endpoint=https://flowforge-studio-om.vercel.app/api/run
curl -fsS "$endpoint?example=delivery" | jq '.request' | \
  curl -fsS -H 'Content-Type: application/json' --data-binary @- "$endpoint"
```

## Flag unusual courier fees

Open **Templates → Unusual courier fees** or [try the read-only example](https://flowforge-studio-om.vercel.app/api/run?example=outliers). Seven synthetic invoices have fees from ₹450 to ₹521. Invoice CR-103 has a ₹4,500 fee, so **Find outliers** routes it to **Review fee**.

For each input value, the step measures its distance to the third closest other row. It flags distances above the upper quartile plus 1.5 times the interquartile range of the distances. This is a one-dimensional nearest-neighbour detector. It needs six or more valid numbers, rejects blank cells and keeps both groups in input order. A flag suggests review. A repeated unusual fee may blend into its own group. No external model or paid API is involved.

## Filter rupee amounts

Try a threshold of `₹15,000` in the internship template. Both numeric comparisons accept Indian grouping (`1,25,000`), international grouping (`125,000`) and decimal amounts (`INR 15,000.50`). In comma-separated CSV, quote values containing commas, for example `Northpixel,"₹15,000"`.

Only numeric comparisons normalize the amount. Output keeps the original cell text. Invalid grouping such as `1,50` routes a cell to **No** and raises a validation error when used as a threshold. No currency conversion is performed.

## Optional account workspace

Without configuration the app opens in guest mode and hides account controls. To enable private cross-device saves in a separate Supabase project, apply [database/workspace.sql](database/workspace.sql) once to an empty database. Apply [database/scheduling.sql](database/scheduling.sql) for the run trigger column, [database/sharing.sql](database/sharing.sql) for team permissions and [database/daily.sql](database/daily.sql) for private schedules, in that order, then apply [database/larger-workflows.sql](database/larger-workflows.sql) for larger graphs. Set the Auth site URL to the app origin and allow the exact confirmation redirect. Configure a working email provider if public signups require confirmation. Supabase's [default SMTP service](https://supabase.com/docs/guides/auth/auth-smtp) restricts recipients.

Set the build variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project URL and a publishable key. Rebuild the app. Both values are visible to the browser. Never use an administrative key. Row-level policies authorize each signed-in account against its own snapshots and summaries. The database assigns timestamps, caps saved versions and prunes old run summaries separately for each account.

Sign in from **My workspace**. Cloud editors start fresh and save explicit snapshots, run summaries and opted-in daily inputs. Signing out clears the editor and returns to the guest draft. To move a guest workflow into an account, export it before signing in, import the JSON, then save a snapshot.

The signup screen defaults to a team-only delivery notice with an option to continue on this device. Set `VITE_PUBLIC_SIGNUP=true` at build time only after verifying public confirmation delivery. This flag hides the notice. Supabase still controls registration and delivery.

## Share a saved version

In **My workspace → Team**, copy your FlowForge ID and give it to a collaborator. The owner chooses an exact saved version and grants read access to the collaborator’s ID. Review the workflow rules and field names before sharing. No invitation email is sent.

For teammates without an account, select a saved version in **Team → Teammate without an account? → Download selected version**. Review the rules, labels and field names before passing on the JSON. The recipient can use **Templates → Import workflow** as a guest. This transfers an independent copy with no CSV rows, run history or account IDs. Downloads cannot be revoked.

Each version allows ten recipients. **Shared with me** lists the newest 40 incoming versions. Refresh to see changes. A recipient opens a copy, supplies their own CSV for a custom workflow, and can save a new version in their own account. Only the original owner can grant access to the original version. Recipients can leave and owners can revoke. This stops future reads of the original. It cannot recall copies already opened or saved. Run history stays private.

### Daily worker setup

Use a unique random 32-byte secret encoded as 64 hexadecimal characters. Set it as the server-only production variable `CRON_SECRET` on Vercel. Never add a client prefix. Store only the SHA-256 digest of the exact UTF-8 string in the private runner table. With an administrative PostgreSQL client, pass the digest as a parameter in this statement.

```sql
insert into flowforge_jobs.runner(verifier) values (decode($1,'hex'));
```

The cron request uses bearer authorization. The server passes the credential to the configured Supabase project through a private request header. The database verifies the digest before claiming jobs or recording results. No service-role key is needed. The deployment check probes readiness with and without authentication and does not run a job. The built-in deployment schedule is configured in `vercel.json`. Local Vite previews test the editor. The worker and policies can be exercised together without external calls using `node --test tests/daily.test.mjs`.

## Development and verification

Use Node.js 24 and npm. No environment file is required for guest mode.

```sh
npm ci
npm test
npm run build
npm run dev
```

For an optional end-to-end check, run `npm run build` and `npm exec vite preview -- --host 127.0.0.1 --port 5173` in one terminal. In a separate Python environment with Playwright and Chromium installed, run `python tests/ui_smoke.py`. Run `python tests/actions_smoke.py` to cover node selection, JSON uploads, report downloads and simulated GitHub refreshes on desktop and mobile. Run `python tests/schedule_smoke.py` against the same preview to test timers with browser clock controls. Set `CHROME_BIN` for a custom Chromium executable or `STUDIO_URL` for an existing test deployment.

For a configured release, run `node checks/workspace.mjs` with the two build variables in the environment. The Vercel build performs this check before compiling. It reads public Auth settings and requests zero rows from each private table as a guest. A misconfigured host, invalid key or an unexpected permission response stops the build. It never signs up a user, sends mail or reads workflow data. A successful check still needs a live account test to establish that a particular user can sign in.

The Node suite runs the SQL bootstrap in a disposable PostgreSQL instance via PGlite. It simulates Supabase roles and user IDs and tests the real grants, limits and row-level policies.

To check the account interface without creating a user, run this separate test build and preview in a shell. In another terminal run `python tests/account_smoke.py`. Playwright intercepts auth and database traffic for the reserved test hostname. These fixtures test client behavior. Live verification still requires a configured Supabase project and a real signup.

```sh
VITE_SUPABASE_URL=https://flowforge.test.invalid VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_fixture npm run build -- --outDir dist/account-test
npm exec vite preview -- --outDir dist/account-test --host 127.0.0.1 --port 5173
```

## Hosting

The project includes a Vite build and a Vercel function. Use the repository root, Node 24, the build command `node checks/workspace.mjs && npm run build` and the output directory `dist`. Keep the API on the same origin as the editor. Static file hosting alone cannot run the engine.

React Flow provides the canvas. Papa Parse handles CSV. Icons come from Lucide and fonts from Fontsource (Manrope and IBM Plex Mono). See the package lock for versions and dependency licenses.
