import { useEffect, useState } from 'react'

// Live wallpapers are your own videos: `pnpm add-wallpaper <video>` re-encodes them into public/wallpapers/
// (1280x720 H.264, since they sit under a blur and 4K is wasted) and rewrites public/wallpapers/index.json,
// which is what this reads. Both are gitignored.
export type Wallpaper = { file: string; name: string }

let list: Promise<Wallpaper[]> | null = null
const load = () =>
  (list ??= fetch('/wallpapers/index.json', { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<Wallpaper[]>) : []))
    .catch(() => []))

/** The installed wallpapers, or null while loading. */
export function useWallpapers(): Wallpaper[] | null {
  const [value, setValue] = useState<Wallpaper[] | null>(null)
  useEffect(() => {
    void load().then(setValue)
  }, [])
  return value
}

export const wallUrl = (file: string) => `/wallpapers/${encodeURIComponent(file)}`
