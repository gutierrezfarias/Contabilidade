import assert from 'node:assert/strict'
import test from 'node:test'
import { consultPublicCnpj } from '../src/services/cnpjService.ts'

test('provider bloqueia entradas invalidas e alfanumericas sem fetch', async (context) => {
  let calls = 0
  context.mock.method(globalThis, 'fetch', async () => { calls += 1; return new Response('{}') })
  for (const value of ['12ABC34501DE35', '12abc34501de35', '12.ABC.345/01DE-35']) {
    await assert.rejects(() => consultPublicCnpj(value), /nao foi homologado/)
  }
  for (const value of ['', '12ABC', '12ABC34501DE34', '12ABC34501D@35']) {
    await assert.rejects(() => consultPublicCnpj(value), /invalido/)
  }
  assert.equal(calls, 0)
})

test('provider usa somente URL canonica de CNPJ numerico valido', async (context) => {
  let url = ''
  context.mock.method(globalThis, 'fetch', async (input) => {
    url = String(input)
    return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } })
  })
  await consultPublicCnpj('48.013.461/0001-25')
  assert.equal(url, 'https://publica.cnpj.ws/cnpj/48013461000125')
})
