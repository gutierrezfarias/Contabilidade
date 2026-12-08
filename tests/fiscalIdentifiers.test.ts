import assert from 'node:assert/strict'
import test from 'node:test'
import {
  detectTaxIdentifierType,
  formatCnpj,
  formatCnpjInput,
  isNumericCnpj,
  isValidCnpj,
  isValidCpf,
  normalizeCnpj,
  taxIdentifiersEqual,
} from '../src/utils/fiscalIdentifiers.ts'

const official = '12ABC34501DE35'
const numeric = '48013461000125'

test('normaliza e valida exemplos oficial e legado', () => {
  assert.equal(normalizeCnpj(' 12.abc.345/01de-35\t\n'), official)
  assert.equal(normalizeCnpj('48.013.461/0001-25'), numeric)
  assert.equal(formatCnpj(official), '12.ABC.345/01DE-35')
  assert.equal(isValidCnpj(official), true)
  assert.equal(isValidCnpj(numeric), true)
})

test('contrato de vazio, null, undefined, simbolos, unicode e tamanhos', () => {
  assert.equal(normalizeCnpj(''), '')
  assert.throws(() => normalizeCnpj(null as unknown as string), /string/)
  assert.throws(() => normalizeCnpj(undefined as unknown as string), /string/)
  for (const value of ['12ABC34501D@35', '12ÁBC34501DE35', official.slice(0, 13), `${official}9`]) {
    assert.equal(isValidCnpj(value), false)
  }
  assert.throws(() => formatCnpj(`${official}9`), /invalido/)
})

test('formatter progressivo nao lanca nem trunca excesso', () => {
  assert.equal(formatCnpjInput('12a@b'), '12.AB')
  assert.equal(formatCnpjInput('12abc34501de35'), '12.ABC.345/01DE-35')
  assert.equal(formatCnpjInput(`${official}9`), `${official}9`)
  assert.equal(formatCnpjInput(null as unknown as string), '')
})

test('rejeita repeticoes e DV invalido; igualdade e capability sao explicitas', () => {
  for (const digit of '0123456789') assert.equal(isValidCnpj(digit.repeat(14)), false)
  assert.equal(isValidCnpj('12ABC34501DE34'), false)
  assert.equal(taxIdentifiersEqual(official, '12.ABC.345/01DE-35'), true)
  assert.equal(isNumericCnpj(numeric), true)
  assert.equal(isNumericCnpj('12345678901234'), true)
})

test('CPF permanece independente', () => {
  assert.equal(isValidCpf('529.982.247-25'), true)
  assert.equal(isValidCpf('529.982.247-24'), false)
  assert.equal(detectTaxIdentifierType('529.982.247-25'), 'cpf')
  assert.equal(detectTaxIdentifierType(official), 'cnpj')
})

test('pontuacao visual e whitespace sao removidos sem perder zeros', () => {
  assert.equal(normalizeCnpj('48..013/461--0001 25'), numeric)
  assert.equal(normalizeCnpj('00 000 000 0001 91'), '00000000000191')
})

test('cobre DVs zero e restos zero e um com massas de zeros iniciais', () => {
  for (const value of ['00000000000604', '00000000001406', '00000000001830', '00000000001910']) {
    assert.equal(isValidCnpj(value), true)
  }
})
