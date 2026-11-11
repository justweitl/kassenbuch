import { expect, it } from 'vitest'
import { parseEuroMitVorzeichen, parseMenge } from './eingabe.ts'

it('liest Preise und Mengen deutsch ein', () => {
  expect(parseEuroMitVorzeichen('249,00')).toBe(24900)
  expect(parseEuroMitVorzeichen('-10,5')).toBe(-1050)
  expect(parseEuroMitVorzeichen('abc')).toBeNull()
  expect(parseMenge('1,5')).toBe(1.5)
  expect(parseMenge('2')).toBe(2)
  expect(parseMenge('0')).toBeNull()
  expect(parseMenge('1,2345')).toBeNull()
})
