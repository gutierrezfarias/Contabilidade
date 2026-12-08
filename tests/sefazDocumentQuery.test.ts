import assert from 'node:assert/strict'
import test from 'node:test'

test('query DF-e real mantem tenant e gera dual-read canonico formatado e caixa', async (context) => {
  context.mock.module('../src/services/supabase.ts', { exports: { supabase: {} } })
  const { applyDfeSearch, applyDfeTenantScope } = await import('../src/services/sefazDocumentService.ts')
  const calls: Array<[string, string, string | boolean]> = []
  const query = {
    eq(column: string, value: string | boolean) { calls.push(['eq', column, value]); return this },
    ilike(column: string, value: string) { calls.push(['ilike', column, value]); return this },
    or(value: string) { calls.push(['or', value]); return this },
  }
  const scoped = applyDfeTenantScope(query, 'org-1', 'client-1')
  applyDfeSearch(scoped, '12.abc.345/01de-35', 'document')
  assert.deepEqual(calls.slice(0, 3), [
    ['eq', 'organization_id', 'org-1'], ['eq', 'active', true], ['eq', 'client_id', 'client-1'],
  ])
  const filter = calls.find((call) => call[0] === 'or')?.[1] ?? ''
  for (const value of ['12ABC34501DE35', '12abc34501de35', '12.ABC.345/01DE-35', '12.abc.345/01de-35']) assert.ok(String(filter).includes(value))
})
