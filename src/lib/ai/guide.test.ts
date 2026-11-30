import { describe, expect, it } from 'vitest'
import { guideIntent, guideReply } from './guide'

describe('guideIntent', () => {
  it('spots log in and sign up questions', () => {
    expect(guideIntent('login error')).toEqual(['login'])
    expect(guideIntent('Where do I sign up?')).toEqual(['signup'])
    expect(guideIntent('how to register my store')).toEqual(['signup'])
    expect(guideIntent('I cannot log in, where to sign up')).toEqual(['signup', 'login'])
    expect(guideIntent('how do I make an account')).toEqual(['login', 'signup'])
  })
  it('spots questions about the other header links', () => {
    expect(guideIntent('where do I find shelves')).toEqual(['shelves'])
    expect(guideIntent('where do I look for brands')).toEqual(['brands'])
    expect(guideIntent('where can I see the prices')).toEqual(['prices'])
    expect(guideIntent('how much does it cost')).toEqual(['prices'])
    expect(guideIntent('how do I list my shelf as a store owner')).toEqual(['stores'])
    expect(guideIntent('where are shelves and prices')).toEqual(['prices', 'shelves'])
  })
  it('leaves shelf briefs to the planner', () => {
    expect(guideIntent('Banana chips under ₹5,000')).toEqual([])
    expect(guideIntent('Cookies in Indiranagar')).toEqual([])
    expect(guideIntent('Cheapest 7-day shelf')).toEqual([])
  })
})

describe('guideReply', () => {
  it('says when a signed-in visitor has no log in button', () => {
    expect(guideReply(['login'], [])).toMatch(/already signed in/)
    expect(guideReply(['prices'], ['prices'])).toMatch(/circled it/)
  })
})
