import assert from 'node:assert/strict'
import test from 'node:test'
import { assessBrasilApiCapability, consultCnpj } from '../api/clientes/importar-documento.ts'
import type { ImportedClient } from '../api/clientes/importar-documento.ts'

const fallback: ImportedClient = {
  bairro: '', cep: '', cidade: '', cnaePrincipal: '', cnpj: '48.013.461/0001-25', complemento: '',
  email: '', endereco: '', estado: '', naturezaJuridica: '', nomeFantasia: '', numero: '', porte: '',
  razaoSocial: 'fallback', regimeTributario: '', situacaoCadastral: '', telefone: '',
}

test('BrasilAPI aceita somente CNPJ numerico valido e canonico', () => {
  assert.deepEqual(assessBrasilApiCapability('48.013.461/0001-25'), {
    compatible: true,
    canonicalCnpj: '48013461000125',
    reason: '',
  })
})

test('BrasilAPI bloqueia alfanumerico sem remover letras', () => {
  for (const value of ['12.ABC.345/01DE-35', '12.abc.345/01de-35']) {
    const result = assessBrasilApiCapability(value)
    assert.equal(result.compatible, false)
    assert.equal(result.canonicalCnpj, '12ABC34501DE35')
    assert.match(result.reason, /nao foi homologada/)
  }
})

test('BrasilAPI bloqueia DV, tamanho e caractere invalidos', () => {
  for (const value of ['48.013.461/0001-24', '4801346100012', '48.013.461/0001@25']) {
    assert.equal(assessBrasilApiCapability(value).compatible, false)
  }
})

test('consulta chama fetch fake apenas para CNPJ numerico valido', async () => {
  const calls: string[] = []
  const fakeFetch = (async (input: string | URL | Request) => {
    calls.push(String(input))
    return new Response(JSON.stringify({ cnpj: '48013461000125', razao_social: 'Provider' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }) as typeof fetch
  const result = await consultCnpj('48.013.461/0001-25', fallback, fakeFetch)
  assert.equal(calls.length, 1)
  assert.equal(result.razaoSocial, 'Provider')

  await consultCnpj('12.ABC.345/01DE-35', fallback, fakeFetch)
  await consultCnpj('12.ABC.345/01DE-34', fallback, fakeFetch)
  assert.equal(calls.length, 1)
})
