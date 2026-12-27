// TinyTeX goes to C:\ProgramData when the user's own folder has a space or an accent in it (see tex.ts). By default every
// user of the computer may add files there, so one could put a program next to pdflatex, or make the whole folder first
// (security audit #61). So a folder there is used only if it and everything in it belongs to this user (or to Windows and
// its administrators), and it is closed to everyone else before that is checked.
import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { dirname, join } from 'path'
import { promisify } from 'util'

// 1. the folder's own owner, before anything is changed; 2. close it (what is inside inherits that); 3. every owner in it.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$dir = $env:QP_FOLDER
$me = if ($env:QP_OWNER) { $env:QP_OWNER } else { [Security.Principal.WindowsIdentity]::GetCurrent().User.Value }
$ours = @($me, 'S-1-5-18', 'S-1-5-32-544')
function Test-Owner($item) { $ours -contains $item.GetAccessControl('Owner').GetOwner([Security.Principal.SecurityIdentifier]).Value }
if (-not (Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir) }
$top = Get-Item -LiteralPath $dir -Force
if (($top.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not (Test-Owner $top)) { 'other'; exit }
[void](& "$env:SystemRoot\\System32\\icacls.exe" $dir /inheritance:r /grant:r "*$($me):(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' /q)
if ($LASTEXITCODE) { 'icacls failed'; exit }
foreach ($item in Get-ChildItem -LiteralPath $dir -Recurse -Force) { if (-not (Test-Owner $item)) { 'other'; exit } }
'ok'
`

// Makes the folder if it isn't there. false = someone else's, or it couldn't be checked: don't use it.
// `owner`: for the check only, to stand in for another user.
export async function secureFolder(dir: string, owner = ''): Promise<boolean> {
  if (process.platform !== 'win32') return true
  try {
    const { stdout } = await promisify(execFile)(
      join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')],
      { windowsHide: true, env: { ...process.env, QP_FOLDER: dir, QP_OWNER: owner } })
    if (stdout.trim() === 'ok') return true
    console.error(`[tex] ${dir} is not used:`, stdout.trim())
  } catch (e) { console.error(`[tex] ${dir} could not be checked:`, e) }
  return false
}

// The TinyTeX folder in use, '' = none. dirs: see managedDirs. `known` was checked and closed before, so it needs no
// second look (the check takes a few seconds with a whole TinyTeX in it).
export async function findTexFolder(dirs: string[], known: string, secure = secureFolder): Promise<string> {
  if (dirs.length < 2) return dirs[0]
  for (const dir of [known, ...dirs]) if (dirs.includes(dir) && existsSync(dir) && (dir === known || (await secure(dirname(dir))))) return dir
  return ''
}
