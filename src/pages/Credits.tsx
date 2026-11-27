import { PHOTOS, type PhotoKey, photoSrc } from '../lib/photos'

/** CC BY and CC BY-SA require naming the author and licence of every photograph shown. */
export default function Credits() {
  const keys = Object.keys(PHOTOS) as PhotoKey[]
  return (
    <div className="wrap page" style={{ maxWidth: 900 }}>
      <h1 className="h1">Photo credits</h1>
      <p className="muted" style={{ margin: '12px 0 28px' }}>
        The photographs on Shelf Theory come from Wikimedia Commons and stand in for the stores’ own until they are taken.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
        {keys.map((k) => {
          const p = PHOTOS[k]
          return (
            <li key={k} style={{ display: 'grid', gridTemplateColumns: '96px 1fr', gap: 16, alignItems: 'center' }}>
              <img src={photoSrc(k, true)} alt="" width={96} height={64} loading="lazy" style={{ width: 96, height: 64, objectFit: 'cover', borderRadius: 6 }} />
              <span className="small">
                <a href={p.page} target="_blank" rel="noreferrer">{p.alt}</a> by {p.by}, <a href={p.licenceUrl} target="_blank" rel="noreferrer">{p.licence}</a>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
