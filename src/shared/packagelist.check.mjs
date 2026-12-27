// Run: node --no-warnings src/shared/packagelist.check.mjs
import assert from 'node:assert/strict'
import { describePackages } from './packagelist.ts'

const files = ['tikz.sty', 'acmart.cls', 'IEEEtran.bst', 'amsmath.sty', 'tikz.sty']
let list = describePackages(files, ['tikz.sty'])
assert.deepEqual(list.map((p) => [p.name, p.kind, p.installed]), [
  ['acmart', 'class', true], ['amsmath', 'package', true], ['tikz', 'package', false], ['IEEEtran.bst', 'bibstyle', true]
], 'the class first, then packages by name, then bibliography styles; duplicates merged')
assert.ok(describePackages(files, null).every((p) => p.installed === null), 'unchecked: unknown, not "missing"')
assert.deepEqual(describePackages([], []), [])
console.log('packagelist.check: ok')
