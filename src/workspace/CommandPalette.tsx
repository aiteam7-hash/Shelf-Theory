import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, LayoutPanelTop, Package, Store as StoreIcon, Timer, type LucideIcon } from 'lucide-react'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { openAsk } from '../components/ShelfAI'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useStore } from '../lib/store'
import type { DB, Role } from '../lib/types'
import { bookingLabel } from '../components/ui'
import { byId, productOf, storeOf, supplierOf } from '../lib/logic'
import type { NavItem } from './shared'

export interface Entry {
  id: string
  group: 'Pages' | 'Actions' | 'Trials' | 'Bookings' | 'Stores' | 'Shelves' | 'Products'
  label: string
  sub?: string
  to: string
  icon: LucideIcon
}

/** Everything the palette can jump to for one signed-in role, scoped the way that role's workspace is. */
export function paletteEntries(db: DB, role: Role, ids: { supplierId: string; storeId: string }, nav: NavItem[]): Entry[] {
  const out: Entry[] = []
  for (const n of nav) out.push({ id: 'nav' + n.to, group: n.to.startsWith('/app') ? 'Pages' : 'Actions', label: n.label, to: n.to, icon: n.icon })
  const act = (label: string, to: string) => out.push({ id: 'act' + label, group: 'Actions', label, to, icon: ArrowRight })
  const stores = (list = db.stores) => list.forEach((s) => out.push({ id: s.id, group: 'Stores', label: s.name, sub: s.neighbourhood, to: `/stores/${s.id}`, icon: StoreIcon }))
  const shelves = (list = db.shelves) => list.forEach((s) => out.push({ id: s.id, group: 'Shelves', label: `${byId(db.stores, s.storeId)?.name ?? ''} · ${s.title || s.location}`, sub: `${s.widthCm} cm · ${s.category}`, to: `/shelves/${s.id}`, icon: LayoutPanelTop }))

  if (role === 'supplier') {
    if (!nav.some((n) => n.to === '/shelves')) act('Find shelves', '/shelves')
    act('Add a product', '/app/supplier/products')
    for (const b of db.bookings.filter((x) => x.supplierId === ids.supplierId))
      out.push({ id: b.id, group: 'Trials', label: `${productOf(db, b).name} at ${storeOf(db, b).name}`, sub: `${storeOf(db, b).neighbourhood} · ${bookingLabel[b.status]}`, to: b.status === 'approved' ? `/checkout/${b.id}` : `/app/supplier/trials/${b.id}`, icon: Timer })
    stores()
    shelves(db.shelves.filter((s) => s.status === 'open'))
    for (const p of db.products.filter((x) => x.supplierId === ids.supplierId)) out.push({ id: p.id, group: 'Products', label: p.name, sub: `${p.packSize} · ${p.category}`, to: '/app/supplier/products', icon: Package })
  } else if (role === 'retailer') {
    act('Take shelf photo', '/app/retailer/photos')
    act('Record sales', '/app/retailer/stock')
    act('List a shelf', '/app/retailer/shelves')
    const mine = db.bookings.filter((x) => x.storeId === ids.storeId)
    for (const b of mine)
      out.push({ id: b.id, group: 'Trials', label: `${productOf(db, b).name} · ${supplierOf(db, b).name}`, sub: bookingLabel[b.status], to: b.status === 'requested' ? '/app/retailer/requests' : `/app/retailer/trial/${b.id}`, icon: Timer })
    stores(db.stores.filter((s) => s.id === ids.storeId))
    shelves(db.shelves.filter((s) => s.storeId === ids.storeId))
    const seen = new Set<string>()
    for (const b of mine) {
      const p = productOf(db, b)
      if (seen.has(p.id)) continue
      seen.add(p.id)
      out.push({ id: p.id, group: 'Products', label: p.name, sub: supplierOf(db, b).name, to: `/app/retailer/trial/${b.id}`, icon: Package })
    }
  } else {
    act('Find shelves', '/shelves')
    for (const b of db.bookings)
      out.push({ id: b.id, group: 'Bookings', label: `${productOf(db, b).name} at ${storeOf(db, b).name}`, sub: `${supplierOf(db, b).name} · ${bookingLabel[b.status]}`, to: `/app/admin/bookings/${b.id}`, icon: Timer })
    stores()
    shelves()
    for (const p of db.products) out.push({ id: p.id, group: 'Products', label: p.name, sub: byId(db.suppliers, p.supplierId)?.name, to: `/suppliers/${p.supplierId}`, icon: Package })
  }
  return out
}

const ORDER: Entry['group'][] = ['Pages', 'Actions', 'Trials', 'Bookings', 'Products', 'Shelves', 'Stores']

export function CommandPalette({ open, onOpenChange, role, nav }: { open: boolean; onOpenChange: (o: boolean) => void; role: Role; nav: NavItem[] }) {
  const { db, session } = useStore()
  const go = useNavigate()
  const entries = useMemo(() => (open ? paletteEntries(db, role, session, nav) : []), [open, db, role, session, nav])
  const groups = ORDER.map((g) => [g, entries.filter((e) => e.group === g)] as const).filter(([, l]) => l.length)
  const [query, setQuery] = useState('')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[10vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[580px]" showCloseButton={false}>
        <DialogTitle className="sr-only">Search the workspace</DialogTitle>
        <DialogDescription className="sr-only">Type to find a page, trial, store, shelf or product, then press Enter to open it.</DialogDescription>
        <Command className="bg-paper [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground">
          <div className="[&_[data-slot=command-input-wrapper]]:h-14 [&_[data-slot=command-input-wrapper]]:border-[var(--rule-s)] [&_[data-slot=command-input-wrapper]]:px-4">
            <CommandInput value={query} onValueChange={setQuery} placeholder="Search, or ask Shelf AI: shelf under 10k near Indiranagar" className="h-14 min-h-0 border-0 px-0 text-base shadow-none sm:text-[15px]" />
          </div>
          <CommandList className="max-h-[min(60vh,440px)] px-2 pb-2">
            <CommandEmpty className="py-10 text-center text-sm text-muted-foreground">Nothing matches that. Try a store, product or neighbourhood.</CommandEmpty>
            {query.trim().length > 2 && (
              <CommandGroup heading="Shelf AI">
                <CommandItem
                  value={`ask shelf ai ${query}`}
                  onSelect={() => {
                    onOpenChange(false)
                    openAsk(query)
                    setQuery('')
                  }}
                  className="min-h-11 cursor-pointer gap-3 rounded-md px-3 py-2 data-[selected=true]:bg-accent"
                >
                  <span className="size-4 rounded-full" style={{ background: 'radial-gradient(circle at 35% 30%, #F3D9A4, #C9974E 40%, var(--oxblood) 80%)' }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">Ask Shelf AI: “{query}”</span>
                </CommandItem>
              </CommandGroup>
            )}
            {groups.map(([g, list]) => (
              <CommandGroup key={g} heading={g}>
                {list.map((e) => (
                  <CommandItem
                    key={e.group + e.id}
                    value={`${e.label} ${e.sub ?? ''} ${e.id}`}
                    onSelect={() => {
                      onOpenChange(false)
                      go(e.to)
                    }}
                    className="min-h-11 cursor-pointer gap-3 rounded-md px-3 py-2 data-[selected=true]:bg-accent"
                  >
                    <e.icon className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{e.label}</span>
                    {e.sub && <span className="hidden max-w-[45%] truncate text-xs text-muted-foreground sm:inline">{e.sub}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
          <div className="hidden items-center gap-4 border-t border-[var(--rule-s)] px-4 py-2.5 text-xs text-muted-foreground sm:flex" aria-hidden>
            <span><kbd className="font-mono">Enter</kbd> to open</span>
            <span><kbd className="font-mono">Esc</kbd> to close</span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
