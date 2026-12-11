import { expect, it } from 'vitest'
import { displayText, displayTextWith } from './businesses'

/**
 * The address rule, pinned.
 *
 * The dataset publishes addresses as contributors typed them: 38 of 778 are entirely
 * lowercase and 17 have a comma with no space after it. A per-record fix would repair the one
 * that happened to be in a screenshot and leave the rest, so the rule lives here.
 *
 * Rule: raise the first letter of a word that is entirely lowercase. Never lowercase anything.
 */
it('raises lowercase words and spaces the commas', () => {
  expect(displayText('thotagaruvu junction,arilova')).toBe('Thotagaruvu Junction, Arilova')
  expect(displayText('beach road,near kali temple')).toBe('Beach Road, Near Kali Temple')
})

it('never lowercases, so acronyms and mixed case survive', () => {
  expect(displayText('MVP COLONY')).toBe('MVP COLONY')
  expect(displayText('Road No 12, MVP Colony')).toBe('Road No 12, MVP Colony')
  expect(displayText('McDowell House')).toBe('McDowell House')
})

it('leaves words that start with a digit or already carry case alone', () => {
  expect(displayText('3rd lane, sector 7')).toBe('3rd Lane, Sector 7')
  expect(displayText('eSeva centre')).toBe('eSeva Centre')
})

it('leaves a token alone when the corpus already knows it in caps', () => {
  // the corpus spells each abbreviation both ways, which is what makes it an abbreviation
  const fmt = displayTextWith(['RK Beach Road', 'rk beach', 'MVP Colony', 'mvp colony', 'KGH Down', 'kgh down'])
  expect(fmt('rk beach road')).toBe('rk Beach Road')
  expect(fmt('mvp colony,near kgh')).toBe('mvp Colony, Near kgh')
  // a lowercase word the corpus has never seen in caps is still a word
  expect(fmt('beach road,near temple')).toBe('Beach Road, Near Temple')
})

it('collapses runs of spaces and trims', () => {
  expect(displayText('  pandurangapuram   main road ')).toBe('Pandurangapuram Main Road')
})
