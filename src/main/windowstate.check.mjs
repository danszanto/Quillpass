// Run: node --no-warnings src/main/windowstate.check.mjs   (Node 24+ strips the TS types)
import assert from 'node:assert/strict'
import { MIN_SIZE, usableState } from './windowstate.ts'

const screen1 = { x: 0, y: 0, width: 1920, height: 1040 }
const screen2 = { x: 1920, y: 0, width: 1280, height: 1000 }
const ok = { x: 100, y: 80, width: 1200, height: 800, maximized: false }
assert.deepEqual(usableState(ok, [screen1]), ok, 'a sound state on a screen is used as it is')
assert.deepEqual(usableState({ ...ok, maximized: true }, [screen1]).maximized, true, 'and the maximized flag with it')
assert.equal(usableState(null, [screen1]), null, 'nothing saved: null (the caller maximizes)')
assert.equal(usableState('junk', [screen1]), null)
assert.equal(usableState({ ...ok, width: 1200.5 }, [screen1]), null, 'a non-integer size is damaged')
assert.equal(usableState({ ...ok, maximized: 'yes' }, [screen1]), null)
assert.equal(usableState({ ...ok, width: MIN_SIZE.width - 1 }, [screen1]), null, 'narrower than the minimum is not trusted')
assert.equal(usableState({ ...ok, height: MIN_SIZE.height - 1 }, [screen1]), null)
assert.ok(usableState({ ...ok, width: MIN_SIZE.width, height: MIN_SIZE.height }, [screen1]), 'exactly the minimum is fine')
assert.equal(usableState({ ...ok, x: 2000 }, [screen1]), null, 'a window left on a monitor that is gone is not restored off screen')
assert.ok(usableState({ ...ok, x: 2000 }, [screen1, screen2]), 'but it is when that monitor is there')
assert.ok(usableState({ ...ok, x: 1500, width: 1200 }, [screen1]), 'a window mostly on screen, partly off, is kept')
assert.equal(usableState({ ...ok, x: 1900, width: 1200 }, [screen1]), null, 'one with only a sliver on screen is not')
console.log('windowstate.check: ok')
