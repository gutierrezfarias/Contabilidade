import assert from 'node:assert/strict'
import test from 'node:test'
import { cnpjReadVariants, findCnpjsInText } from '../src/utils/cnpjExtraction.ts'

test('extrai CNPJs numerico e alfanumerico formatados ou canonicos', () => {
  const text = '12.ABC.345/01DE-35 12abc34501de35 48.013.461/0001-25 48013461000125'
  assert.deepEqual(findCnpjsInText(text), ['12ABC34501DE35', '48013461000125'])
})

test('nao extrai DV invalido, CPF ou numero generico', () => {
  assert.deepEqual(findCnpjsInText('12.ABC.345/01DE-34 529.982.247-25 12345678901234'), [])
})

test('dual-read inclui canonico, formatado e variacoes de caixa sem duplicar identidade', () => {
  assert.deepEqual(cnpjReadVariants('12.ABC.345/01DE-35'), [
    '12ABC34501DE35',
    '12abc34501de35',
    '12.ABC.345/01DE-35',
    '12.abc.345/01de-35',
  ])
  assert.deepEqual(cnpjReadVariants('48.013.461/0001-25'), [
    '48013461000125',
    '48.013.461/0001-25',
  ])
})
