# FlowForge Studio

Build a branching CSV workflow on a canvas, run it, and download the rows that reached each output. The starter example helps a student sort internship listings by monthly stipend. It uses synthetic listings, so you can run it immediately.

[Open the live demo](https://flowforge-studio-om.vercel.app/)

## Try it in one minute

1. Click **Run workflow**. The included eight listings split into five in **Shortlist** and three in **Review later**.
2. Select **Stipend filter** and change **Value** from `15000` to `20000`. Run again. Two listings now meet the threshold.
3. Choose an output tab and click **Export CSV**. The **Run log** lists input and routed row counts for each step.
4. Open **Templates** to try stock monitoring or support triage. Switching templates replaces the current draft. Undo works in the same tab before a refresh.

You can also start a new workflow in Templates. Upload a CSV with a header row, add a node, and connect the output port to an input port. On a phone, tap the two ports in order. Click a wire to disconnect it. Use the fit button to bring the entire graph into view.

## Search a result

Open **Search rows** on an input or output tab. Search checks all columns across every page and keeps the original row numbers for that tab. The output toolbar exports just the matches while a query is active. Escape clears the search. Node counts and the underlying workflow stay unchanged.

## Move a workflow between devices

Open **Templates → Export workflow** to save a versioned JSON file, including unfinished branches. On another device, use **Templates → Import workflow**. Sample workflows reopen with synthetic data. Reopen your own CSV separately for custom workflows.

The file includes field names, rule values, node names and positions. Review those before sharing. It excludes imported rows, results and history. Invalid imports leave the draft intact. Undo can reverse a successful import during the current session.

## What runs where

- **Editor** — React, TypeScript, React Flow, Tailwind CSS and Vite. All fonts and icons ship with the app. The browser keeps one draft containing the workflow name, layout, column references and rule values.
- **Execution** — Express handles `POST /api/run` on Node.js 24. Vite mounts the same handler for development and preview. Vercel hosts it as a function. No separate running machine, credentials, database or paid API is needed for this version.
- **Engine** — `engine/flow.mjs` accepts a bounded tree of operations. A row travels down just one path at each split, so fan-out cannot multiply the dataset. Run order and per-port counts come from the server. The engine does not run user-supplied code or contact external services.
- **Data** — Files are parsed in the browser. Run sends the parsed rows and rules to the API. The application does not write these rows to disk, database or its logs. Responses use `no-store`. Closing or refreshing clears the imported rows, results and tab history. Reopen the CSV to reuse the draft. Use non-sensitive data on the public demo.

## Node behavior

| Node | Behavior |
| --- | --- |
| CSV input | Exactly one per workflow. UTF-8, up to 300 KB, 2,000 data rows, 40 unique named columns. |
| Condition | Yes and No must both connect. Numeric rules accept plain numbers and rupee amounts. Blank or nonnumeric cells follow No for numeric rules. Text comparisons ignore case and surrounding spaces. |
| Trim spaces | Removes leading and trailing whitespace in every column. |
| Deduplicate | Retains the first row for each normalized key. Blank keys are preserved. |
| CSV output | Collects rows in input order. CSV exports include headers and guard against spreadsheet formula prefixes. |

Workflows support up to 24 nodes with one wire per port. Each branch must end at a CSV output. External requests, loops, joins, accounts, background schedules, shared database storage and AI inference are outside this first release. Runs are manual. The API limits the full JSON request to 768 KiB.

## Filter rupee amounts

Try a threshold of `₹15,000` in the internship template. Both numeric comparisons accept Indian grouping (`1,25,000`), international grouping (`125,000`) and decimal amounts (`INR 15,000.50`). In comma-separated CSV, quote values containing commas, for example `Northpixel,"₹15,000"`.

Only numeric comparisons normalize the amount. Output keeps the original cell text. Invalid grouping such as `1,50` routes a cell to **No** and raises a validation error when used as a threshold. No currency conversion is performed.

## Development and verification

Use Node.js 24 and npm. No environment file is required.

```sh
npm ci
npm test
npm run build
npm run dev
```

For an optional end-to-end check, run `npm run build` and `npm exec vite preview -- --host 127.0.0.1 --port 5173` in one terminal. In a separate Python environment with Playwright and Chromium installed, run `python tests/ui_smoke.py`. The test uses browser contexts with desktop and mobile viewports. Set `CHROME_BIN` for a custom Chromium executable or `STUDIO_URL` for an existing test deployment.

## Hosting

The project includes a Vite build and a Vercel function. Use the repository root, Node 24, the build command `npm run build` and the output directory `dist`. Keep the API on the same origin as the editor. Static file hosting alone cannot run the engine.

React Flow provides the canvas. Papa Parse handles CSV. Icons come from Lucide and fonts from Fontsource (Manrope and IBM Plex Mono). See the package lock for versions and dependency licenses.
