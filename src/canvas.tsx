import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Node,
  type Viewport,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { fileToDataUrl, firstImage, loadImage, newItem, nodeTypes, type CardNode } from './cards'
import { uid } from './store.ts'

const NODES_KEY = 'desk-canvas:nodes'
const VIEW_KEY = 'desk-canvas:viewport'
const SORTED_KEY = 'desk-canvas:seeded-sections'
const MIN_ZOOM = 0.1
const MAX_ZOOM = 4
const IMAGE_URL = /^https?:\/\/\S+\.(png|jpe?g|gif|webp|avif|svg)$/i

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the board still works, it just won't survive a reload.
  }
}

const starter = (): CardNode[] => [
  {
    id: uid(),
    type: 'todo',
    position: { x: 120, y: 60 },
    width: 300,
    height: 280,
    data: {
      title: 'Brain dump',
      items: [
        { id: uid(), text: 'Drag me around', done: true },
        { id: uid(), text: 'Press Enter for a new item', done: false },
        { ...newItem(), text: 'Tick something off' },
      ],
    },
  },
  {
    id: uid(),
    type: 'note',
    position: { x: 460, y: 60 },
    width: 300,
    height: 220,
    data: {
      title: 'How this works',
      body: 'Double-click empty space for a new note.\nScroll or pinch to zoom, drag the background to pan.\nDrag a section to move everything in it.\nClick a card edge and press Delete to remove it.',
    },
  },
]

type Rect = { x: number; y: number; w: number; h: number }
const rectOf = (n: Node): Rect => ({
  x: n.position.x,
  y: n.position.y,
  w: n.width ?? n.measured?.width ?? 300,
  h: n.height ?? n.measured?.height ?? 200,
})
// A card belongs to a section when its centre is inside the frame.
const inside = (card: Rect, frame: Rect) =>
  card.x + card.w / 2 > frame.x &&
  card.x + card.w / 2 < frame.x + frame.w &&
  card.y + card.h / 2 > frame.y &&
  card.y + card.h / 2 < frame.y + frame.h

const section = (title: string, tint: string, cards: CardNode[]): CardNode => {
  const rs = cards.map(rectOf)
  const x = Math.min(...rs.map((r) => r.x)) - 48
  const y = Math.min(...rs.map((r) => r.y)) - 84 // room for the title
  return {
    id: uid(),
    type: 'section',
    position: { x, y },
    width: Math.max(...rs.map((r) => r.x + r.w)) + 48 - x,
    height: Math.max(...rs.map((r) => r.y + r.h)) + 48 - y,
    zIndex: -1,
    data: { title, tint },
  }
}

// Runs once per browser, on boards made before sections existed: frames project cards as "Projects",
// images as "Moodboard" and everything else as "Inbox". Pure (StrictMode runs initializers twice); the flag is set in an effect.
function sortIntoSections(nodes: CardNode[]): CardNode[] {
  try {
    if (localStorage.getItem(SORTED_KEY) || nodes.some((n) => n.type === 'section')) return nodes
  } catch {
    return nodes
  }
  const groups: [string, string, CardNode[]][] = [
    ['Projects', '--c-violet', nodes.filter((n) => n.type === 'project')],
    ['Moodboard', '--c-pink', nodes.filter((n) => n.type === 'image')],
    ['Inbox', '--c-mint', nodes.filter((n) => n.type === 'note' || n.type === 'todo')],
  ]
  const frames = groups.filter(([, , cards]) => cards.length).map(([title, tint, cards]) => section(title, tint, cards))
  return [...frames, ...nodes] // frames first, so they draw behind
}

const loadBoard = () => sortIntoSections(read<CardNode[]>(NODES_KEY) ?? starter())

function Board() {
  const [initial] = useState(loadBoard)
  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(initial)
  const [viewport] = useState(() => read<Viewport>(VIEW_KEY) ?? { x: 0, y: 0, zoom: 1 })
  const { screenToFlowPosition, getViewport, setViewport } = useReactFlow<CardNode>()
  const fileInput = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  // The section being dragged and the cards it carries.
  const carry = useRef<{ id: string; last: { x: number; y: number }; ids: Set<string> } | null>(null)

  // Smooth zoom. A mouse wheel moves in coarse steps, so each tick sets a goal and the view eases toward it,
  // keeping the point under the cursor fixed. A trackpad pinch (ctrlKey) follows the fingers 1:1.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let goal: Viewport | null = null
    let raf = 0
    let save = 0
    const persist = (vp: Viewport) => {
      clearTimeout(save)
      save = window.setTimeout(() => write(VIEW_KEY, vp), 300)
    }
    const step = () => {
      if (!goal) return
      const cur = getViewport()
      const t = 0.22 // share of the remaining distance covered per frame: settles in about 150 ms
      const next = {
        x: cur.x + (goal.x - cur.x) * t,
        y: cur.y + (goal.y - cur.y) * t,
        zoom: cur.zoom + (goal.zoom - cur.zoom) * t,
      }
      if (Math.abs(goal.zoom - next.zoom) < 0.0005 && Math.abs(goal.x - next.x) < 0.5 && Math.abs(goal.y - next.y) < 0.5) {
        void setViewport(goal)
        persist(goal)
        goal = null
        return
      }
      void setViewport(next)
      raf = requestAnimationFrame(step)
    }
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('.nowheel')) return // let textareas scroll
      e.preventDefault()
      const base = goal ?? getViewport()
      const box = el.getBoundingClientRect()
      const px = e.clientX - box.left
      const py = e.clientY - box.top
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1 // lines or pages to pixels
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, base.zoom * Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.002))))
      const k = zoom / base.zoom
      const target = { zoom, x: px - (px - base.x) * k, y: py - (py - base.y) * k }
      cancelAnimationFrame(raf)
      if (e.ctrlKey) {
        goal = null
        void setViewport(target)
        persist(target)
        return
      }
      goal = target
      raf = requestAnimationFrame(step)
    }
    el.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => {
      el.removeEventListener('wheel', onWheel, { capture: true })
      cancelAnimationFrame(raf)
      clearTimeout(save)
    }
  }, [getViewport, setViewport])

  useEffect(() => {
    try {
      localStorage.setItem(SORTED_KEY, '1')
    } catch {
      // can't remember it; harmless, since sorting skips boards that already have a section
    }
  }, [])

  // Edited on another screen: take its copy, so this one doesn't save over it.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      const next = e.key === NODES_KEY && read<CardNode[]>(NODES_KEY)
      if (next) setNodes(next)
    }
    addEventListener('storage', sync)
    return () => removeEventListener('storage', sync)
  }, [setNodes])

  useEffect(() => {
    const t = setTimeout(
      () => write(NODES_KEY, nodes.map(({ measured, selected, dragging, resizing, ...n }) => n)),
      300,
    )
    return () => clearTimeout(t)
  }, [nodes])

  const add = useCallback(
    (type: 'note' | 'todo' | 'project' | 'section', at = { x: innerWidth / 2, y: innerHeight / 2 }) => {
      const p = screenToFlowPosition(at)
      const base = { id: uid(), position: { x: p.x - 150, y: p.y - 24 }, width: 300, selected: true }
      if (type === 'section') {
        const frame: CardNode = {
          ...base,
          type,
          position: { x: p.x - 320, y: p.y - 210 },
          width: 640,
          height: 420,
          zIndex: -1,
          data: { title: '' },
        }
        setNodes((ns) => [frame, ...ns.map((n) => ({ ...n, selected: false }))]) // first, so it draws behind
        requestAnimationFrame(() =>
          document.querySelector<HTMLInputElement>(`.react-flow__node[data-id="${frame.id}"] input.section-title`)?.focus(),
        )
        return
      }
      const node: CardNode =
        type === 'note'
          ? { ...base, type, height: 200, data: { title: '', body: '' } }
          : type === 'project'
            ? { ...base, type, height: 330, data: { title: '', body: '', src: '', href: '' } }
            : { ...base, type, height: 240, data: { title: '', items: [newItem()] } }
      setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), node])
      requestAnimationFrame(() =>
        document.querySelector<HTMLInputElement>(`.react-flow__node[data-id="${node.id}"] input.title`)?.focus(),
      )
    },
    [screenToFlowPosition, setNodes],
  )

  const placeImage = useCallback(
    (src: string, w: number, h: number, at = { x: innerWidth / 2, y: innerHeight / 2 }) => {
      const p = screenToFlowPosition(at)
      const width = 320
      const height = Math.max(120, Math.min(420, Math.round((320 * h) / (w || 1))))
      const node: CardNode = {
        id: uid(),
        type: 'image',
        position: { x: p.x - width / 2, y: p.y - height / 2 },
        width,
        height,
        selected: true,
        data: { src, caption: '' },
      }
      setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), node])
    },
    [screenToFlowPosition, setNodes],
  )

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null
      if (target && (target.matches('input, textarea') || target.isContentEditable)) return
      const file = firstImage(e.clipboardData?.files)
      if (file) {
        e.preventDefault()
        void fileToDataUrl(file).then((img) => img && placeImage(img.src, img.width, img.height))
        return
      }
      const url = e.clipboardData?.getData('text/plain').trim() ?? ''
      if (IMAGE_URL.test(url)) {
        e.preventDefault()
        void loadImage(url)
          .then((img) => placeImage(url, img.naturalWidth, img.naturalHeight))
          .catch(() => {})
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [placeImage])

  return (
    <div ref={wrap} className="flow-wrap">
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          void fileToDataUrl(file).then((img) => img && placeImage(img.src, img.width, img.height))
        }}
      />
      <ReactFlow
        nodes={nodes}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStart={(_, node) => {
          if (node.type !== 'section') return
          const frame = rectOf(node)
          carry.current = {
            id: node.id,
            last: node.position,
            ids: new Set(nodes.filter((n) => n.type !== 'section' && inside(rectOf(n), frame)).map((n) => n.id)),
          }
        }}
        onNodeDrag={(_, node) => {
          const c = carry.current
          if (!c || c.id !== node.id) return
          const dx = node.position.x - c.last.x
          const dy = node.position.y - c.last.y
          c.last = node.position
          setNodes((ns) =>
            ns.map((n) => (c.ids.has(n.id) ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n)),
          )
        }}
        onNodeDragStop={() => (carry.current = null)}
        defaultViewport={viewport}
        onMoveEnd={(_, vp) => write(VIEW_KEY, vp)}
        onDoubleClick={(e) => {
          if ((e.target as Element).classList.contains('react-flow__pane')) add('note', { x: e.clientX, y: e.clientY })
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          const at = { x: e.clientX, y: e.clientY }
          const file = firstImage(e.dataTransfer.files)
          if (file) void fileToDataUrl(file).then((img) => img && placeImage(img.src, img.width, img.height, at))
        }}
        zoomOnDoubleClick={false}
        zoomOnScroll={false} // the eased wheel zoom above replaces these
        zoomOnPinch={false}
        elevateNodesOnSelect={false} // a selected section must stay behind its cards
        onlyRenderVisibleElements
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        deleteKeyCode={['Backspace', 'Delete']}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.4} />
        <Panel position="bottom-center" className="toolbar">
          <button type="button" onClick={() => add('note')}>+ Note</button>
          <button type="button" onClick={() => add('todo')}>+ To-do</button>
          <button type="button" onClick={() => add('project')}>+ Project</button>
          <button type="button" onClick={() => add('section')}>+ Section</button>
          <button type="button" onClick={() => fileInput.current?.click()}>+ Image</button>
        </Panel>
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

export default function Canvas() {
  return (
    <div className="canvas">
      <ReactFlowProvider>
        <Board />
      </ReactFlowProvider>
    </div>
  )
}
