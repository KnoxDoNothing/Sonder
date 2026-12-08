import { describe, it, expect } from 'vitest'
import { SCENES, STYLES, POSES, generatePlan } from './data'

describe('plan generator', () => {
  it('gives at least 8 tasks, each with separate husband and wife steps', () => {
    for (const sc of SCENES) for (const st of STYLES) {
      const t = generatePlan(sc.id, st.id)
      expect(t.length).toBeGreaterThanOrEqual(8)
      for (const k of t) {
        expect(k.steps.some(x => x.who === 'husband')).toBe(true)
        expect(k.steps.some(x => x.who === 'wife')).toBe(true)
      }
    }
  })
  it('never suggests a sitting pose where there is no seat', () => {
    const t = generatePlan('beach', 'korean')
    expect(t.some(k => k.pose.sit)).toBe(false)
  })
  it('style changes the order of poses', () => {
    const a = generatePlan('cafe', 'korean').map(k => k.pose.id).join()
    const b = generatePlan('cafe', 'cinema').map(k => k.pose.id).join()
    expect(a).not.toBe(b)
  })
  it('every pose has its own drawing', () => {
    expect(new Set(POSES.map(p => JSON.stringify(p.sk))).size).toBe(POSES.length)
  })
})
