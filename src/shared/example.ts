// The example paper a new installation starts with: a joke paper with a made-up history, kept only on this computer.
// Its two people: Daniel Szanto, a real GitHub account (his own picture and profile link), and Claude, whose avatar is
// drawn here instead of fetched from GitHub and who has no profile link.

import type { GitHubUser } from './types'

export const EXAMPLE_FULL_NAME = 'gitpaper-example/Example-Paper'
export const EXAMPLE_TITLE = 'The Transmission Line Eel: Electrophorus as a Biological Transmission Line Pulse Generator'
// The example paper before 0.11; an installation that still has that one keeps showing its own title.
export const OLD_EXAMPLE_TITLE = 'Counting Crabs: Citizen Science in Tidal Pool Surveys'

export interface ExamplePerson { login: string; name: string; real?: true }
export const EXAMPLE_PEOPLE: ExamplePerson[] = [
  { login: 'danszanto', name: 'Daniel Szanto', real: true }, // starts it, reviews it, submits it
  { login: 'claude[bot]', name: 'Claude' }                   // writes the text and answers the review
]

// Someone looking around in the example paper without signing in. What they save or comment there is by "you".
export const GUEST: GitHubUser = { login: 'you', name: 'You', avatar_url: '' }

// In any case: Windows' folders don't tell the two apart. A repo of this name on GitHub is never listed or downloaded (security audit #56).
export const isExample = (fullName: string): boolean => fullName.toLowerCase() === EXAMPLE_FULL_NAME.toLowerCase()
// A drawn example person, or the guest: no GitHub picture, no profile link. Not Daniel, whose account is real and is in other papers too.
export const isExamplePerson = (login: string): boolean => login.toLowerCase() === GUEST.login || EXAMPLE_PEOPLE.some((p) => !p.real && p.login === login.toLowerCase())
