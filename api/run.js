import { fromRecords } from '../engine/records.mjs'
import sales from '../engine/sales.json' with { type: 'json' }
import dispatch from '../engine/dispatch.json' with { type: 'json' }
import outliers from '../engine/outliers.json' with { type: 'json' }
import delivery from '../engine/delivery.json' with { type: 'json' }
import express from 'express'
import { execute, InputError } from '../engine/flow.mjs'

const app = express()
app.disable('x-powered-by')
app.disable('etag')
app.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  // A reproducible public example. Only POST accepts caller-provided workflows.
  const examples = { delivery, outliers, dispatch, sales }
  const example = req.query.example
  if (req.method === 'GET' && typeof example === 'string' && Object.hasOwn(examples, example)) {
    const request = examples[example]
    return res.json({ request, response: execute(request) })
  }
  if (req.method !== 'POST')
    return res
      .set('Allow', 'GET, POST')
      .status(405)
      .json({ error: 'Use POST or GET ?example=delivery.' })
  if (!req.is('application/json')) return res.status(415).json({ error: 'Send JSON.' })
  next()
})
const limit = 768 * 1024
app.use(express.json({ limit, inflate: false }))
app.use((req, res) => {
  // Some serverless hosts parse the body before Express receives the request.
  if (Buffer.byteLength(JSON.stringify(req.body ?? null)) > limit)
    return res
      .status(413)
      .json({ error: 'Reduce your input to less than 768 KB including workflow data.' })
  // Send the exported rules with every call. No stored webhook secrets or account access.
  if (req.body && Object.hasOwn(req.body, 'workflow')) {
    const { workflow, records } = req.body
    if (workflow?.format !== 'flowforge/1' || !workflow.graph)
      throw new InputError('Expected a FlowForge workflow export.')
    const { columns, rows } = fromRecords(records)
    const result = execute({
      columns,
      rows,
      nodes: workflow.graph.steps,
      links: workflow.graph.links,
    })
    return res.json({
      trace: result.trace,
      results: result.results.map((output) => ({
        id: output.id,
        records: output.rows.map((row) =>
          Object.fromEntries((output.columns ?? columns).map((field, i) => [field, row[i]])),
        ),
      })),
    })
  }
  res.json(execute(req.body))
})
app.use((err, _req, res, _next) => {
  if (err instanceof InputError)
    return res.status(422).json({ error: err.message, nodeId: err.nodeId })
  if (err.status === 413)
    return res.status(413).json({ error: 'Input too large. Use a smaller CSV.' })
  if (err.status >= 400 && err.status < 500)
    return res.status(err.status).json({ error: 'Invalid request data.' })
  res.status(500).json({ error: 'Run failed. Try again.' })
})
export default app
