// Run: npm run build:store        builds the Microsoft Store package, release/Quillpass-Store-<version>.appx
//      node scripts/build-store.mjs --self-test
// The package is not signed and can't be installed as it is: it is uploaded to Partner Center, and Microsoft signs it.
// Needs the Windows SDK (its makeappx and makepri). The rest of the settings come from electron-builder.yml.
import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// From Partner Center, Product identity (MICROSOFT-STORE.md). The Store refuses a package with any other values, so with
// these stand-ins the package is only good for trying it on this computer.
const IDENTITY = { identityName: 'Quillpass.Test', publisher: 'CN=Quillpass Test', publisherDisplayName: 'Quillpass Test' }

// The Store wants four numbers, the first not 0 and the last 0: 0.19.2 is 1.19.2.0 there, and 1.0.0 will be 2.0.0.0.
function storeVersion(version) {
  const m = version.match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!m) throw new Error(`Not a release version: ${version}`)
  return `${Number(m[1]) + 1}.${m[2]}.${m[3]}.0`
}
const setVersion = (manifest, version) => {
  const out = manifest.replace(/(<Identity\b[^>]*\bVersion=")[^"]*(")/, (_, a, b) => a + storeVersion(version) + b)
  if (out === manifest) throw new Error('No version found in the manifest')
  return out
}

function sdkTools() {
  const bin = 'C:\\Program Files (x86)\\Windows Kits\\10\\bin'
  const found = existsSync(bin) ? readdirSync(bin).filter((v) => existsSync(join(bin, v, 'x64', 'makeappx.exe'))) : []
  if (!found.length) throw new Error('The Windows SDK is needed (makeappx.exe)')
  return join(bin, found.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1), 'x64')
}

if (process.argv.includes('--self-test')) {
  const { default: assert } = await import('node:assert/strict')
  assert.equal(storeVersion('0.19.2'), '1.19.2.0')
  assert.equal(storeVersion('1.0.0'), '2.0.0.0') // still newer than every 0.x
  assert.throws(() => storeVersion('1.0.0-beta'))
  const xml = '<?xml version="1.0"?>\n<Package>\n<Identity Name="a"\n  ProcessorArchitecture="x64"\n  Version="0.19.2.0" />\n<TargetDeviceFamily MinVersion="10.0.1.0" /></Package>'
  assert.equal(setVersion(xml, '0.19.2'), xml.replace('0.19.2.0', '1.19.2.0'))
  assert.throws(() => setVersion('<Package/>', '0.19.2'))
  console.log('self-test: ok')
} else {
  process.env.ELECTRON_BUILDER_WINDOWS_KITS_PATH ??= sdkTools()
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  if (IDENTITY.identityName === 'Quillpass.Test') console.log('Stand-in identity: this package is for testing, the Store will refuse it.')
  const { build } = await import('electron-builder')
  await build({
    win: ['appx'], x64: true, publish: 'never',
    config: {
      extraMetadata: { microsoftStore: true }, // src/main/userdata.ts reads this
      appx: {
        ...IDENTITY, applicationId: 'Quillpass', displayName: 'Quillpass', backgroundColor: '#0d1525', languages: ['en-US'],
        artifactName: 'Quillpass-Store-${version}.${ext}', minVersion: '10.0.17763.0', maxVersionTested: '10.0.26100.0'
      },
      appxManifestCreated: (file) => writeFileSync(file, setVersion(readFileSync(file, 'utf8'), version))
    }
  })
}
