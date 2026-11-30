import { describe, expect, it } from 'vitest'
import { buildSeed } from '../seed'
import { quickAnswer, workspaceFacts } from './workspace'
import { workspaceGuide } from './guide'

describe('workspace Shelf AI', () => {
  it('builds facts from the store’s own trials, with penalty days', () => {
    const f = workspaceFacts(buildSeed(), 'retailer', 'st2')
    expect(f).toMatch(/Live trials: \d/)
    expect(f).toMatch(/penalty days/)
  })
  it('answers photo and return questions without Gemini', () => {
    const db = buildSeed()
    expect(quickAnswer(db, 'retailer', 'st2', 'is today’s photo done?')).toMatch(/photo/)
    expect(quickAnswer(db, 'retailer', 'st2', 'when can I return the packs?')).toMatch(/Returns open on|returns are open/)
    expect(quickAnswer(db, 'retailer', 'st2', 'tell me a joke')).toBeNull()
  })
  it('turns how-to questions into a place to circle', () => {
    expect(workspaceGuide('how do I connect WhatsApp?', 'retailer')?.target).toBe('whatsapp')
    expect(workspaceGuide('whatsapp', 'supplier')?.target).toBe('whatsapp')
    expect(workspaceGuide('where do I add a product?', 'supplier')?.target).toBe('products')
    expect(workspaceGuide('where do I list a shelf?', 'retailer')?.target).toBe('shelves')
    expect(workspaceGuide('which store sold the most?', 'supplier')).toBeNull()
  })
})
