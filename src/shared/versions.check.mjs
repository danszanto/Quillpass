// Run: node --no-warnings src/shared/versions.check.mjs
import assert from 'node:assert/strict'
import { cleanLabel, versionSlug } from './versions.ts'

const free = () => false
assert.equal(versionSlug("Submitted to ICML '26!", free), 'submitted-to-icml-26')
assert.equal(versionSlug('  Café draft  ', free), 'cafe-draft')
assert.equal(versionSlug('???', free), 'version', 'nothing usable: a default name')
assert.equal(versionSlug('v1', (s) => s === 'v1' || s === 'v1-2'), 'v1-3', 'never reuses a name')
assert.equal(versionSlug('x'.repeat(200), free).length, 50)
assert.equal(cleanLabel('  Camera   ready '), 'Camera ready')
assert.throws(() => cleanLabel('   '), /name/)
assert.throws(() => cleanLabel('x'.repeat(121)), /under/)
console.log('versions.check: ok')
