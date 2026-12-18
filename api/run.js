import express from 'express'
import { execute, InputError } from '../engine/flow.mjs'

const app = express()
app.disable('x-powered-by')
app.disable('etag')
app.use((req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.set('Allow', 'POST').status(405).json({ error: 'Use POST.' })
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
