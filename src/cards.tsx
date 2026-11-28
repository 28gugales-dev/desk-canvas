import { useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { uid } from './store.ts'
import {
  NodeResizer,
  NodeToolbar,
  Position,
  useReactFlow,
  type Node,
  type NodeProps,
} from '@xyflow/react'

export type Item = { id: string; text: string; done: boolean }
export type NoteNode = Node<{ title: string; body: string; tint?: string }, 'note'>
export type TodoNode = Node<{ title: string; items: Item[]; tint?: string }, 'todo'>
export type ImageNode = Node<{ src: string; caption: string; tint?: string }, 'image'>
export type ProjectNode = Node<
  { title: string; body: string; src: string; href: string; tint?: string },
  'project'
>
// A labeled, tinted frame drawn behind cards; dragging it carries the cards inside (see canvas.tsx).
export type SectionNode = Node<{ title: string; tint?: string }, 'section'>
export type CardNode = NoteNode | TodoNode | ImageNode | ProjectNode | SectionNode

export const newItem = (): Item => ({ id: uid(), text: '', done: false })

export const TINTS = ['--c-violet', '--c-blue', '--c-mint', '--c-coral', '--c-amber', '--c-pink'] as const

// shortcut: images live in localStorage as downscaled WebP data URLs; move to IndexedDB if boards get big.
const MAX_SIDE = 1200

export const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image failed to load'))
    img.src = src
  })

export async function fileToDataUrl(file: Blob): Promise<{ src: string; width: number; height: number } | null> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const { naturalWidth: w, naturalHeight: h } = img
    if (!w || !h) return null
    const k = Math.min(1, MAX_SIDE / Math.max(w, h))
    const width = Math.round(w * k)
    const height = Math.round(h * k)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.drawImage(img, 0, 0, width, height)
    return { src: canvas.toDataURL('image/webp', 0.82), width, height }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const firstImage = (list: FileList | null | undefined) =>
  Array.from(list ?? []).find((f) => f.type.startsWith('image/'))

const tintStyle = (tint?: string) =>
  tint ? ({ '--accent': `var(${tint})` } as CSSProperties) : undefined

function Resizer({ selected }: { selected: boolean }) {
  return (
    <NodeResizer
      isVisible={selected}
      minWidth={200}
      minHeight={120}
      lineClassName="resize-line"
      handleClassName="resize-handle"
    />
  )
}

function TintPicker({ id, tint, selected }: { id: string; tint?: string; selected: boolean }) {
  const { updateNodeData } = useReactFlow<CardNode>()
  const choices: (string | undefined)[] = [undefined, ...TINTS]
  return (
    <NodeToolbar isVisible={selected} position={Position.Top} className="glass tint-picker">
      {choices.map((t) => (
        <button
          key={t ?? 'none'}
          type="button"
          className={`tint-swatch nodrag${t ? '' : ' none'}`}
          aria-label={t ? t.replace('--c-', '') : 'No tint'}
          aria-pressed={tint === t}
          style={t ? { background: `var(${t})` } : undefined}
          onClick={() => updateNodeData(id, { tint: t })}
        />
      ))}
    </NodeToolbar>
  )
}

function NoteCard({ id, data, selected }: NodeProps<NoteNode>) {
  const { updateNodeData } = useReactFlow<CardNode>()
  return (
    <>
      <TintPicker id={id} tint={data.tint} selected={selected} />
      <div className="card" data-tint={data.tint} style={tintStyle(data.tint)}>
        <Resizer selected={selected} />
        <div className="kicker">Note</div>
        <input
          className="title nodrag"
          value={data.title}
          placeholder="Untitled"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <textarea
          className="body nodrag nowheel"
          value={data.body}
          placeholder="Write something…"
          onChange={(e) => updateNodeData(id, { body: e.target.value })}
        />
      </div>
    </>
  )
}

function TodoCard({ id, data, selected }: NodeProps<TodoNode>) {
  const { updateNodeData } = useReactFlow<CardNode>()
  const focusId = useRef<string | null>(null)
  const { items } = data
  const set = (next: Item[]) => updateNodeData(id, { items: next })
  const patch = (itemId: string, change: Partial<Item>) =>
    set(items.map((it) => (it.id === itemId ? { ...it, ...change } : it)))
  const insertAfter = (i: number) => {
    const it = newItem()
    focusId.current = it.id
    set([...items.slice(0, i + 1), it, ...items.slice(i + 1)])
  }
  const done = items.filter((it) => it.done).length

  return (
    <>
      <TintPicker id={id} tint={data.tint} selected={selected} />
      <div className="card" data-tint={data.tint} style={tintStyle(data.tint)}>
        <Resizer selected={selected} />
        <div className="kicker">
          To-do <span className="count">{done}/{items.length}</span>
        </div>
        <input
          className="title nodrag"
          value={data.title}
          placeholder="Untitled list"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <ul className="items nowheel">
          {items.map((it, i) => (
            <li key={it.id} className={it.done ? 'done' : undefined}>
              <input
                type="checkbox"
                className="nodrag"
                checked={it.done}
                aria-label={it.text || 'Item'}
                onChange={() => patch(it.id, { done: !it.done })}
              />
              <input
                className="nodrag"
                value={it.text}
                placeholder="To-do"
                ref={(el) => {
                  if (el && focusId.current === it.id) {
                    el.focus()
                    focusId.current = null
                  }
                }}
                onChange={(e) => patch(it.id, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    insertAfter(i)
                  } else if (e.key === 'Backspace' && it.text === '' && items.length > 1) {
                    e.preventDefault()
                    focusId.current = (items[i - 1] ?? items[i + 1]).id
                    set(items.filter((x) => x.id !== it.id))
                  }
                }}
              />
            </li>
          ))}
        </ul>
        <button type="button" className="add nodrag" onClick={() => insertAfter(items.length - 1)}>
          + Add item
        </button>
      </div>
    </>
  )
}

function ImageCard({ id, data, selected }: NodeProps<ImageNode>) {
  const { updateNodeData } = useReactFlow<CardNode>()
  return (
    <>
      <TintPicker id={id} tint={data.tint} selected={selected} />
      <div className="card image-card" data-tint={data.tint} style={tintStyle(data.tint)}>
        <Resizer selected={selected} />
        <div className="cover">
          <img src={data.src} alt={data.caption} draggable={false} />
        </div>
        <input
          className="caption nodrag"
          value={data.caption}
          placeholder="Caption"
          onChange={(e) => updateNodeData(id, { caption: e.target.value })}
        />
      </div>
    </>
  )
}

function ProjectCard({ id, data, selected }: NodeProps<ProjectNode>) {
  const { updateNodeData } = useReactFlow<CardNode>()
  const [over, setOver] = useState(false)
  return (
    <>
      <TintPicker id={id} tint={data.tint} selected={selected} />
      <div
        className={`card project-card${over ? ' is-drop' : ''}`}
        data-tint={data.tint}
        style={tintStyle(data.tint)}
        onDragOver={(e: DragEvent) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e: DragEvent) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          const file = firstImage(e.dataTransfer.files)
          if (file) void fileToDataUrl(file).then((img) => img && updateNodeData(id, { src: img.src }))
        }}
      >
        <Resizer selected={selected} />
        {data.src ? (
          <div className="cover">
            <img src={data.src} alt={data.title} draggable={false} />
          </div>
        ) : (
          <div className="cover empty">Drop an image</div>
        )}
        <div className="project-text">
          <div className="kicker">Project</div>
          <input
            className="title nodrag"
            value={data.title}
            placeholder="Untitled"
            onChange={(e) => updateNodeData(id, { title: e.target.value })}
          />
          <textarea
            className="body nodrag nowheel"
            rows={3}
            value={data.body}
            placeholder="One line about it"
            onChange={(e) => updateNodeData(id, { body: e.target.value })}
          />
          {data.href && (
            <a className="project-link nodrag" href={data.href} target="_blank" rel="noreferrer">
              Open ↗
            </a>
          )}
        </div>
      </div>
    </>
  )
}

function SectionCard({ id, data, selected }: NodeProps<SectionNode>) {
  const { updateNodeData } = useReactFlow<CardNode>()
  return (
    <>
      <TintPicker id={id} tint={data.tint} selected={selected} />
      <div className="section" style={tintStyle(data.tint)}>
        <NodeResizer
          isVisible={selected}
          minWidth={260}
          minHeight={180}
          lineClassName="resize-line"
          handleClassName="resize-handle"
        />
        <input
          className="section-title nodrag"
          value={data.title}
          placeholder="Section"
          size={Math.max(8, data.title.length + 1)}
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
      </div>
    </>
  )
}

export const nodeTypes = { note: NoteCard, todo: TodoCard, image: ImageCard, project: ProjectCard, section: SectionCard }
