import assert from 'node:assert/strict'
import test from 'node:test'
import type { AdminClient } from '../src/types/adminClients.ts'
import { prepareAdminClientForSave } from '../src/utils/adminClientCnpj.ts'

type Call = { operation: string; table: string; payload?: unknown; filter?: [string, unknown]; options?: unknown }

function client(cnpj: string): AdminClient {
  return {
    id: 'org-1', name: 'Cliente', cnpj, active: true, contactName: '', email: '', phone: '',
    cep: '', address: '', addressComplement: '', neighborhood: '', city: '', state: '',
    discountPercent: 0, subscriptionExempt: false, notes: '', apps: [],
  }
}

function completeClient(cnpj: string): AdminClient {
  return {
    id: 'org-1', name: 'Cliente Completo', cnpj, active: false,
    contactName: 'Contato Fiscal', email: 'fiscal@example.test', phone: '+55 11 99999-0000',
    cep: '01001-000', address: 'Praça da Sé, 100', addressComplement: 'Sala 12',
    neighborhood: 'Sé', city: 'São Paulo', state: 'SP', discountPercent: 12.5,
    subscriptionExempt: true, notes: 'Configuração administrativa preservada',
    apps: [{
      id: 'subscription-existing', applicationId: 'fiscal', applicationName: 'Fiscal', status: 'teste',
      monthlyPrice: 199.9, discountPercent: 7.5, subscriptionExempt: false,
      exemptionUntil: '2026-12-31', startedAt: '2026-08-01', nextBillingDate: '2026-09-01',
    }],
  }
}

test('helper Admin preserva a regra de CNPJ vazio', () => {
  assert.equal(prepareAdminClientForSave(client('   ')).cnpj, '')
})

test('helper Admin rejeita parcial e excesso deterministicamente', () => {
  assert.throws(() => prepareAdminClientForSave(client('12ABC34501DE3')), /CNPJ/)
  assert.throws(() => prepareAdminClientForSave(client('12ABC34501DE359')), /CNPJ/)
})

test('saveAdminClient valida antes do Supabase e envia payload canonico', async (context) => {
  const calls: Call[] = []
  let profileFailures = 0
  const fakeSupabase = {
    from(table: string) {
      return {
        update(payload: unknown) {
          const call: Call = { operation: 'update', table, payload }; calls.push(call)
          return { async eq(column: string, value: unknown) { call.filter = [column, value]; return { error: null } } }
        },
        async upsert(payload: unknown, options?: unknown) {
          calls.push({ operation: 'upsert', table, payload, options })
          if (table === 'admin_client_profiles' && profileFailures > 0) {
            profileFailures--
            return { error: { message: 'column cep does not exist' } }
          }
          return { error: null }
        },
      }
    },
  }
  context.mock.module('../src/services/supabase.ts', { exports: { supabase: fakeSupabase } })
  const { saveAdminClient } = await import('../src/services/adminClientService.ts')

  for (const invalid of ['12.ABC.345/01DE-34', '12ABC34501DE3', '12ABC34501DE359', '12ABC34501D@35']) {
    await assert.rejects(saveAdminClient(client(invalid)), /CNPJ/)
  }
  assert.equal(calls.length, 0)

  for (const [input, expected] of [
    ['12.abc.345/01de-35', '12ABC34501DE35'],
    ['12ABC34501DE35', '12ABC34501DE35'],
    ['48.013.461/0001-25', '48013461000125'],
    ['', ''],
  ]) {
    await saveAdminClient(client(input))
    const organization = calls.findLast((call) => call.table === 'organizations')
    assert.deepEqual(organization?.filter, ['id', 'org-1'])
    assert.equal((organization?.payload as { cnpj: string }).cnpj, expected)
    assert.equal((organization?.payload as { name: string }).name, 'Cliente')
    assert.ok(calls.some((call) => call.table === 'admin_client_profiles' && call.operation === 'upsert'))
  }

  const beforeComplete = calls.length
  await saveAdminClient(completeClient('12.abc.345/01de-35'))
  const completeCalls = calls.slice(beforeComplete)
  const organization = completeCalls.find((call) => call.table === 'organizations')
  assert.deepEqual(organization?.filter, ['id', 'org-1'])
  assert.deepEqual(organization?.payload, {
    name: 'Cliente Completo', cnpj: '12ABC34501DE35', active: false,
  })

  const profile = completeCalls.find((call) => call.table === 'admin_client_profiles')
  const profilePayload = profile?.payload as Record<string, unknown>
  assert.deepEqual({ ...profilePayload, updated_at: '<timestamp>' }, {
    organization_id: 'org-1', contact_name: 'Contato Fiscal', email: 'fiscal@example.test',
    phone: '+55 11 99999-0000', cep: '01001-000', address: 'Praça da Sé, 100',
    address_complement: 'Sala 12', neighborhood: 'Sé', city: 'São Paulo', state: 'SP',
    discount_percent: 12.5, subscription_exempt: true,
    notes: 'Configuração administrativa preservada', updated_at: '<timestamp>',
  })
  assert.match(String(profilePayload.updated_at), /^\d{4}-\d{2}-\d{2}T/)

  const subscriptions = completeCalls.find((call) => call.table === 'organization_app_subscriptions')
  assert.deepEqual(subscriptions?.options, { onConflict: 'organization_id,application_id' })
  const appPayload = (subscriptions?.payload as Array<Record<string, unknown>>)[0]
  assert.deepEqual({ ...appPayload, updated_at: '<timestamp>' }, {
    organization_id: 'org-1', application_id: 'fiscal', application_name: 'Fiscal', status: 'teste',
    monthly_price: 199.9, discount_percent: 7.5, subscription_exempt: false,
    exemption_until: '2026-12-31', started_at: '2026-08-01', next_billing_date: '2026-09-01',
    updated_at: '<timestamp>',
  })
  assert.equal(JSON.stringify(completeCalls).includes('org-2'), false)

  profileFailures = 1
  const beforeFallback = calls.length
  await saveAdminClient(completeClient('48013461000125'))
  const fallbackProfiles = calls.slice(beforeFallback).filter((call) => call.table === 'admin_client_profiles')
  assert.equal(fallbackProfiles.length, 2)
  const legacy = fallbackProfiles[1].payload as Record<string, unknown>
  assert.equal(legacy.organization_id, 'org-1')
  assert.equal(legacy.contact_name, 'Contato Fiscal')
  assert.equal(legacy.email, 'fiscal@example.test')
  assert.equal(legacy.phone, '+55 11 99999-0000')
  assert.equal(legacy.address, 'Praça da Sé, 100')
  assert.equal(legacy.city, 'São Paulo')
  assert.equal(legacy.state, 'SP')
  assert.equal(legacy.discount_percent, 12.5)
  assert.equal(legacy.subscription_exempt, true)
  assert.equal(legacy.notes, 'Configuração administrativa preservada')
  assert.equal('cep' in legacy, false)
  assert.equal('address_complement' in legacy, false)
  assert.equal('neighborhood' in legacy, false)
})
