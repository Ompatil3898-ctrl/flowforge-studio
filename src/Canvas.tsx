import { inputs, outputs } from '../engine/actions.mjs'
import { categories, controls, initialConfig, columnsBefore } from './catalog'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  applyNodeChanges,
  useReactFlow,
  useViewport,
  type Connection,
  type NodeProps,
  type Node,
  type Edge,
  type NodeChange,
  MarkerType,
  BackgroundVariant,
} from '@xyflow/react'
import {
  CircleCheck,
  CircleAlert,
  Plus,
  Minus,
  Maximize,
  LoaderCircle,
  X,
  Cable,
  ArrowRight,
  Waypoints,
} from 'lucide-react'
import {
  ops,
  outputPorts,
  usesField,
  createsCycle,
  limits,
  specs,
  palette,
  type Link,
  type Graph,
  type Kind,
  type Run,
  type Sheet,
  type Step,
} from './model'

const mobileMode = window.matchMedia('(max-width: 620px) and (orientation: portrait)')
function onLayoutChange(fn: () => void) {
  mobileMode.addEventListener('change', fn)
  return () => mobileMode.removeEventListener('change', fn)
}
// Keep a single set of graph coordinates across phone and desktop layouts.
type Point = { x: number; y: number }
const screenPosition = ({ x, y }: Point, portrait: boolean) =>
  portrait ? { x: y * 1.05, y: x * 0.6 } : { x, y }
const savedPosition = ({ x, y }: Point, portrait: boolean) =>
  portrait ? { x: y / 0.6, y: x / 1.05 } : { x, y }

type BlockNode = Node<
  {
    step: Step
    active: boolean
    filename: string
    count?: number
    busy: boolean
    invalid: boolean
    trace?: Run['trace'][number]
    portrait: boolean
  },
  'block'
>
function Block({ data }: NodeProps<BlockNode>) {
  const { step: s, active, filename, count, busy, invalid, trace, portrait } = data
  const outgoing = portrait ? Position.Bottom : Position.Right
  const spec = specs[s.kind]
  const Icon = spec.icon
  const tone = s.kind === 'output' && s.variant === 'no' ? 'peach' : spec.tone
  const details: Partial<Record<Kind, string>> = {
    source: filename,
    split: [s.field || 'Select field', ops[s.op ?? 'eq'][1], s.op === 'filled' ? '' : s.value].join(
      ' ',
    ),
    cluster: (s.field || 'Select field') + ' · k-means',
    outlier: (s.field || 'Select field') + ' · 3-NN',
    trim: 'All columns',
    unique: s.field || 'Select field',
    switch: s.field || 'Select column',
    transform: s.field || 'Select column',
    merge: 'Combine incoming rows',
    output: 'Export as CSV',
  }
  const detail =
    details[s.kind] ??
    (inputs.includes(s.kind)
      ? s.config?.repo || filename
      : s.config?.name || s.config?.column || spec.hint)
  const ports = outputPorts(s.kind)
  return (
    <div
      className={
        'block-card tone-' + tone + (active ? ' active' : '') + (invalid ? ' invalid' : '')
      }
    >
      {!inputs.includes(s.kind) && (
        <Handle type="target" position={portrait ? Position.Top : Position.Left} id="in" />
      )}
      <div className="block-title">
        <span className="glyph">
          <Icon size={20} />
        </span>
        <div className="min-w-0">
          <span className="eyebrow">{spec.label}</span>
          <b className="truncate block" title={s.name}>
            {s.name || 'Untitled'}
          </b>
        </div>
        {invalid ? (
          <CircleAlert size={16} className="red status" />
        ) : busy ? (
          <LoaderCircle size={15} className="status animate-spin" />
        ) : trace ? (
          <CircleCheck size={16} className="green status" />
        ) : null}
      </div>
      <div className="block-detail">
        <span className="truncate">{detail}</span>
        {count != null && (
          <span className="rows">
            {count} {count === 1 ? 'row' : 'rows'}
          </span>
        )}
      </div>
      {ports.length > 1
        ? ports.map((port, i) => (
            <div
              key={port}
              className={'port-label ' + port}
              style={
                portrait
                  ? { left: ((i + 0.5) / ports.length) * 100 + '%' }
                  : { top: ((i + 1) / (ports.length + 1)) * 100 + '%' }
              }
            >
              <Handle type="source" position={outgoing} id={port} />
              <small>
                {s.kind === 'switch'
                  ? portrait
                    ? ['1', '2', 'Other'][i]
                    : ['Case 1', 'Case 2', 'Other'][i]
                  : s.kind === 'outlier'
                    ? port === 'yes'
                      ? 'Flag'
                      : 'Rest'
                    : s.kind === 'cluster'
                      ? port === 'yes'
                        ? 'High'
                        : 'Low'
                      : port === 'yes'
                        ? 'Yes'
                        : 'No'}
                {trace ? ' · ' + trace.routed[port] : ''}
              </small>
            </div>
          ))
        : !outputs.includes(s.kind) && <Handle type="source" position={outgoing} id="out" />}
    </div>
  )
}
const types = { block: Block }
const options = { padding: 0.16, maxZoom: 1.12, minZoom: 0.22 }
type Props = {
  graph: Graph
  sheet: Sheet | null
  selected: string
  run: Run | null
  busy: boolean
  invalid?: string
  edit: (g: Graph, layoutOnly?: boolean) => void
  select: (id: string) => void
  error: (text: string) => void
  fitToken: number
}
function asBlock(s: Step, p: Props, portrait: boolean): BlockNode {
  const trace = p.run?.trace.find((t) => t.id === s.id)
  return {
    id: s.id,
    type: 'block',
    position: screenPosition(s, portrait),
    ariaLabel: s.name,
    data: {
      step: s,
      filename: p.sheet?.filename ?? 'Choose CSV',
      busy: p.busy,
      active: s.id === p.selected,
      invalid: p.invalid === s.id,
      count: inputs.includes(s.kind)
        ? p.sheet?.rows.length
        : outputs.includes(s.kind)
          ? trace?.count
          : undefined,
      trace,
      portrait,
    },
  }
}

export default function Canvas(props: Props) {
  const { graph, edit, select, busy, fitToken, error } = props
  const { fitView, zoomIn, zoomOut, screenToFlowPosition } = useReactFlow()
  const { zoom } = useViewport()
  const wrap = useRef<HTMLDivElement>(null)
  const [adding, setAdding] = useState(false)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('All')
  const [line, setLine] = useState('')
  const wire = line === '' ? undefined : graph.links[Number(line)]
  const filtered = palette.filter((k) => {
    if (
      wire &&
      (inputs.includes(k) || outputs.includes(k) || k === 'merge' || outputPorts(k).length !== 1)
    )
      return false
    const category = Object.entries(categories).find(([, kinds]) =>
      (kinds as readonly string[]).includes(k),
    )?.[0]
    const spec = specs[k]
    return (
      (group === 'All' || group === category) &&
      (spec.label + ' ' + spec.hint + ' ' + category)
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    )
  })
  const portrait = useSyncExternalStore(onLayoutChange, () => mobileMode.matches)
  const [nodes, setNodes] = useState<BlockNode[]>(() =>
    graph.steps.map((s) => asBlock(s, props, portrait)),
  )
  useEffect(() => {
    setNodes((prev) =>
      graph.steps.map((s) => ({
        ...prev.find((n) => n.id === s.id),
        ...asBlock(s, props, portrait),
      })),
    )
  }, [graph, props.sheet, props.run, props.selected, props.invalid, busy, portrait])
  useEffect(() => {
    setLine('')
  }, [graph])
  useEffect(() => {
    let t = 0
    const resize = new ResizeObserver(() => {
      clearTimeout(t)
      t = window.setTimeout(() => void fitView({ ...options, duration: 180 }), 100)
    })
    resize.observe(wrap.current!)
    const first = window.setTimeout(() => void fitView({ ...options, duration: 200 }), 75)
    return () => {
      resize.disconnect()
      clearTimeout(t)
      clearTimeout(first)
    }
  }, [fitToken, fitView, portrait])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAdding(false)
        setLine('')
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        line &&
        !busy &&
        !(e.target as HTMLElement).matches('input,select,textarea')
      ) {
        edit({ ...graph, links: graph.links.filter((_, i) => String(i) !== line) })
        setLine('')
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [line, busy, edit, graph])
  const edges = useMemo<Edge[]>(
    () =>
      graph.links.map((l, i) => {
        const color =
          line === String(i)
            ? '#f7f6ff'
            : l.port === 'yes'
              ? '#50d9b2'
              : l.port === 'no'
                ? '#fcab75'
                : '#a18aff'
        return {
          id: String(i),
          source: l.from,
          target: l.to,
          sourceHandle: l.port,
          targetHandle: 'in',
          type: 'default',
          animated: busy,
          interactionWidth: 20,
          style: { stroke: color, strokeWidth: line === String(i) ? 3.5 : 2 },
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color },
        }
      }),
    [graph.links, busy, line],
  )
  function connect(c: Connection) {
    if (busy) return
    const link: Link = { from: c.source, port: c.sourceHandle || 'out', to: c.target }
    if (graph.links.length >= limits.links) return error('Connection limit reached.')
    const merge = graph.steps.find((s) => s.id === link.to)?.kind === 'merge'
    if (
      graph.links.some(
        (l) => (!merge && l.to === link.to) || (l.from === link.from && l.port === link.port),
      )
    )
      return error('Port in use. Select the existing wire to disconnect it first.')
    if (createsCycle(graph.links, link.from, link.to))
      return error('That wire would create a loop.')
    edit({ ...graph, links: [...graph.links, link] })
  }
  function add(kind: Kind, point?: { x: number; y: number }) {
    if (busy || !palette.includes(kind)) return
    setAdding(false)
    if (inputs.includes(kind)) {
      const original = graph.steps.find((s) => s.id === 'input')!
      if (original.kind !== kind) {
        const next: Step = {
          id: 'input',
          kind,
          name: specs[kind].label,
          x: original.x,
          y: original.y,
        }
        if (controls(kind).length) next.config = initialConfig(kind, [])
        edit({
          ...graph,
          custom: true,
          steps: graph.steps.map((s) => (s.id === 'input' ? next : s)),
        })
      }
      select('input')
      return
    }
    if (graph.steps.length >= limits.nodes)
      return error(`A workflow can have up to ${limits.nodes} steps.`)
    const rect = wrap.current!.getBoundingClientRect()
    const pos = screenToFlowPosition(
      point ?? { x: rect.left + rect.width * 0.43, y: rect.top + rect.height * 0.28 },
    )
    if (!point) {
      pos.x -= 110
      pos.y -= 54
      for (
        let i = 0;
        i < limits.nodes &&
        graph.steps
          .map((s) => screenPosition(s, portrait))
          .some((s) => Math.abs(s.x - pos.x) < 230 && Math.abs(s.y - pos.y) < 116);
        i++
      )
        pos.y -= 124
    }
    const step: Step = {
      id: 's' + crypto.randomUUID(),
      kind,
      name: specs[kind].label,
      ...savedPosition(pos, portrait),
    }
    const base = props.sheet?.columns ?? []
    const columns = wire ? columnsBefore(graph, wire.to, base) : base
    if (controls(kind).length) step.config = initialConfig(kind, columns)
    if (usesField(kind)) step.field = columns[0] || ''
    if (kind === 'switch') Object.assign(step, { value: '', value2: '' })
    if (kind === 'transform') Object.assign(step, { mode: 'upper', value: '' })
    if (kind === 'split') Object.assign(step, { op: 'filled', value: '' })
    if (wire) {
      if (graph.links.length >= limits.links) return error('Connection limit reached.')
      if (!filtered.includes(kind)) return
      const from = graph.steps.find((n) => n.id === wire.from)!
      const to = graph.steps.find((n) => n.id === wire.to)!
      step.x = from.x + 310
      step.y = (from.y + to.y) / 2
      const steps = graph.steps.map((n) => (n.x > from.x ? { ...n, x: n.x + 310 } : n))
      const links = graph.links.filter((l) => l !== wire)
      edit({
        ...graph,
        steps: [...steps, step],
        links: [...links, { ...wire, to: step.id }, { from: step.id, port: 'out', to: wire.to }],
      })
    } else edit({ ...graph, steps: [...graph.steps, step] })
    select(step.id)
    if (!point) window.setTimeout(() => void fitView({ ...options, duration: 240 }), 80)
  }
  return (
    <div
      className={portrait ? 'canvas portrait' : 'canvas'}
      ref={wrap}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/flowforge')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        add(e.dataTransfer.getData('application/flowforge') as Kind, {
          x: e.clientX - 80 * zoom,
          y: e.clientY - 28 * zoom,
        })
      }}
    >
      <ReactFlow<BlockNode>
        key={String(portrait)}
        nodes={nodes}
        nodeTypes={types}
        edges={edges}
        fitView
        fitViewOptions={options}
        minZoom={0.16}
        maxZoom={1.75}
        nodesConnectable={!busy}
        nodesDraggable={!busy}
        deleteKeyCode={null}
        edgesReconnectable={false}
        snapToGrid
        snapGrid={[8, 8]}
        onConnect={connect}
        onNodesChange={(changes: NodeChange<BlockNode>[]) =>
          setNodes((n) => applyNodeChanges(changes, n))
        }
        onNodeDragStop={(_, __, moved) =>
          edit(
            {
              ...graph,
              steps: graph.steps.map((s) => {
                const result = moved.find((m) => m.id === s.id)
                return result ? { ...s, ...savedPosition(result.position, portrait) } : s
              }),
            },
            true,
          )
        }
        onNodeClick={(event, node) => {
          // React Flow also sends a node click when tapping a connection handle.
          if ((event.target as Element).closest('.react-flow__handle')) return
          select(node.id)
          setLine('')
          setAdding(false)
        }}
        onPaneClick={() => {
          setLine('')
          setAdding(false)
          select('')
        }}
        onEdgeClick={(_, e) => {
          setLine(e.id)
          setAdding(false)
        }}
        colorMode="dark"
        onlyRenderVisibleElements={false}
      >
        <Background variant={BackgroundVariant.Dots} gap={21} size={1.15} color="#393a4d" />
      </ReactFlow>
      <div className="node-menu">
        <button
          className="btn"
          aria-expanded={adding}
          disabled={busy}
          onClick={() => {
            setSearch('')
            setGroup('All')
            setAdding(!adding)
            setLine('')
          }}
        >
          {adding ? <X size={16} /> : <Plus size={16} />}Add node
        </button>
        {adding && (
          <div className="palette">
            <div className="node-finder">
              <input
                type="search"
                aria-label="Search nodes"
                placeholder={'Search ' + palette.length + ' nodes'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Node category"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
              >
                {['All', ...Object.keys(categories)].map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </div>
            <span className="eyebrow">
              {filtered.length} nodes · {wire ? 'Insert into connection' : 'Inputs replace source'}
            </span>
            {!filtered.length && <p>No matching nodes</p>}
            {filtered.map((k) => {
              const { label, icon: Icon, tone, hint } = specs[k]
              return (
                <button
                  key={k}
                  className={'tone-' + tone}
                  draggable={!inputs.includes(k)}
                  onDragStart={(e) => e.dataTransfer.setData('application/flowforge', k)}
                  onClick={() => add(k)}
                >
                  <span className="glyph">
                    <Icon size={18} />
                  </span>
                  <span>
                    <b>{label}</b>
                    <small>{hint}</small>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
      {wire && !adding && (
        <div className="cut edge-actions">
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              setGroup('All')
              setSearch('')
              setAdding(true)
            }}
          >
            <Plus size={15} />
            Insert
          </button>
          <button
            className="btn"
            disabled={busy}
            onClick={() =>
              edit({ ...graph, links: graph.links.filter((_, i) => String(i) !== line) })
            }
          >
            <Cable size={15} />
            Disconnect
          </button>
        </div>
      )}
      <div className="view-tools">
        <button className="ico" title="Zoom out" onClick={() => void zoomOut()}>
          <Minus />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="ico" title="Zoom in" onClick={() => void zoomIn()}>
          <Plus />
        </button>
        <i />
        <button
          className="ico"
          title="Fit canvas"
          onClick={() => void fitView({ ...options, duration: 200 })}
        >
          <Maximize />
        </button>
      </div>
      <div className="canvas-meta">
        <Waypoints size={14} />
        {graph.steps.length} nodes <ArrowRight size={13} />
        {edges.length} links
      </div>
    </div>
  )
}
