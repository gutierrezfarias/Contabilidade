import { useEffect, useMemo, useRef, useState } from 'react'
import { AdminSerproPlansPanel } from '../../components/admin/AdminSerproPlansPanel'
import { AdminLayout } from '../../components/layout/AdminLayout'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import {
  loadAdminSerproActivity,
  loadAdminSerproCatalog,
  loadAdminSerproContract,
  loadAdminSerproOrganizations,
  loadAdminSerproPlans,
  loadAdminSerproPricing,
  saveAdminSerproContract,
  saveAdminSerproPlan,
} from '../../services/serproService'
import type {
  SerproAdminActivity,
  SerproAdminCredentialStatus,
  SerproContractPlan,
  SerproEnvironment,
  SerproPricing,
  SerproService,
} from '../../types/serpro'

type AdminSerproTab = 'overview' | 'contract' | 'plans' | 'catalog' | 'organizations' | 'activity'

type ContractState = {
  allowManagedMode: boolean
  consumerKey: string
  consumerSecret: string
  consumerSecretReference: string
  contractCnpj: string
  environment: SerproEnvironment
  name: string
  notes: string
  status: string
}

type SectionErrors = Partial<Record<AdminSerproTab, string>>

const blankContract: ContractState = {
  allowManagedMode: false,
  consumerKey: '',
  consumerSecret: '',
  consumerSecretReference: '',
  contractCnpj: '',
  environment: 'homologacao',
  name: 'Contrato Serpro CONT HUB',
  notes: '',
  status: 'draft',
}

const blankActivity: SerproAdminActivity = { auditLogs: [], requests: [], usage: [] }

const tabs: Array<{ id: AdminSerproTab; label: string }> = [
  { id: 'overview', label: 'Visao geral' },
  { id: 'contract', label: 'Contrato global CONT HUB' },
  { id: 'plans', label: 'Planos comerciais' },
  { id: 'catalog', label: 'Catalogo de servicos' },
  { id: 'organizations', label: 'Escritorios habilitados' },
  { id: 'activity', label: 'Consumo, custos e auditoria' },
]

function money(value: number) {
  return new Intl.NumberFormat('pt-BR', { currency: 'BRL', style: 'currency' }).format(value || 0)
}

function rowText(row: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = row[key]
    if (value !== null && value !== undefined && String(value).trim()) return String(value)
  }
  return 'Nao informado'
}

function formatDate(value: unknown) {
  if (!value) return 'Nao informado'
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('pt-BR')
}

function organizationSettings(organization: Record<string, unknown>) {
  const settings = organization.serproSettings
  return settings && typeof settings === 'object' ? settings as Record<string, unknown> : null
}

function sectionErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback
  const message = error.message.toLowerCase()
  return message.includes('sessao') || message.includes('permissao') || message.includes('acesso')
    ? error.message
    : fallback
}

export function AdminSerpro() {
  const [activeTab, setActiveTab] = useState<AdminSerproTab>('overview')
  const [contract, setContract] = useState<ContractState>(blankContract)
  const [credentialStatus, setCredentialStatus] = useState<SerproAdminCredentialStatus | null>(null)
  const [services, setServices] = useState<SerproService[]>([])
  const [pricing, setPricing] = useState<SerproPricing[]>([])
  const [organizations, setOrganizations] = useState<Array<Record<string, unknown>>>([])
  const [plans, setPlans] = useState<SerproContractPlan[]>([])
  const [activity, setActivity] = useState<SerproAdminActivity>(blankActivity)
  const [sectionErrors, setSectionErrors] = useState<SectionErrors>({})
  const [message, setMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingPlanCode, setSavingPlanCode] = useState('')
  const credentialRequestId = useRef(0)

  const managedOrganizations = useMemo(
    () => organizations.filter((organization) => {
      const settings = organizationSettings(organization)
      return Boolean(settings?.managed_mode_enabled ?? settings?.managedModeEnabled)
        || String(settings?.access_mode ?? settings?.accessMode ?? '') === 'cont_hub_managed'
    }),
    [organizations],
  )

  const recentErrors = useMemo(() => {
    const failedStatuses = new Set(['blocked', 'error', 'failed', 'rejected'])
    const failedRequests = activity.requests.filter((request) => failedStatuses.has(String(request.status ?? '').toLowerCase())).length
    return failedRequests + Object.keys(sectionErrors).length
  }, [activity.requests, sectionErrors])

  const totals = useMemo(() => ({
    activeServices: services.filter((service) => service.status === 'active').length,
    managedReady: Boolean(credentialStatus?.available && credentialStatus.consumerKeyConfigured && credentialStatus.consumerSecretConfigured),
    organizations: managedOrganizations.length,
    plans: plans.length,
    recentErrors,
  }), [credentialStatus, managedOrganizations.length, plans.length, recentErrors, services])

  async function load() {
    credentialRequestId.current += 1
    setLoading(true)
    const nextErrors: SectionErrors = {}
    try {
      const results = await Promise.allSettled([
        loadAdminSerproContract(),
        loadAdminSerproCatalog(),
        loadAdminSerproPricing(),
        loadAdminSerproOrganizations(),
        loadAdminSerproPlans(),
        loadAdminSerproActivity(),
      ])
      const [contractResult, catalogResult, pricingResult, organizationResult, planResult, activityResult] = results

      if (contractResult.status === 'fulfilled') {
        const response = contractResult.value
        const contractRow = response.contract
        setContract({
          ...blankContract,
          allowManagedMode: Boolean(contractRow?.allow_managed_mode ?? contractRow?.allowManagedMode),
          contractCnpj: String(contractRow?.contract_cnpj ?? contractRow?.contractCnpj ?? ''),
          environment: String(contractRow?.environment ?? 'homologacao') === 'producao' ? 'producao' : 'homologacao',
          name: String(contractRow?.name ?? blankContract.name),
          notes: String(contractRow?.notes ?? ''),
          status: String(contractRow?.status ?? 'draft'),
        })
        setCredentialStatus(response.credential)
      } else {
        setContract({ ...blankContract })
        setCredentialStatus(null)
        nextErrors.contract = sectionErrorMessage(contractResult.reason, 'Nao foi possivel carregar o contrato global.')
        console.error('[ADMIN SERPRO] Falha ao carregar contrato global.', contractResult.reason)
      }

      if (catalogResult.status === 'fulfilled') {
        setServices(catalogResult.value.services)
      } else {
        setServices([])
        nextErrors.catalog = sectionErrorMessage(catalogResult.reason, 'Nao foi possivel carregar o catalogo de servicos.')
        console.error('[ADMIN SERPRO] Falha ao carregar catalogo.', catalogResult.reason)
      }

      if (pricingResult.status === 'fulfilled') {
        setPricing(pricingResult.value.pricing)
      } else {
        setPricing([])
        nextErrors.activity = sectionErrorMessage(pricingResult.reason, 'Nao foi possivel carregar custos, consumo e auditoria.')
        console.error('[ADMIN SERPRO] Falha ao carregar custos por servico.', pricingResult.reason)
      }

      if (organizationResult.status === 'fulfilled') {
        const response = organizationResult.value as {
          organizations: Array<Record<string, unknown>>
          settings?: Array<Record<string, unknown>>
        }
        const settingsByOrganization = new Map(
          (response.settings ?? []).map((settings) => [String(settings.organization_id ?? settings.organizationId), settings]),
        )
        setOrganizations(response.organizations.map((organization) => ({
          ...organization,
          serproSettings: organization.serproSettings ?? settingsByOrganization.get(String(organization.id)) ?? null,
        })))
      } else {
        setOrganizations([])
        nextErrors.organizations = sectionErrorMessage(organizationResult.reason, 'Nao foi possivel carregar os escritorios habilitados.')
        console.error('[ADMIN SERPRO] Falha ao carregar escritorios.', organizationResult.reason)
      }

      if (planResult.status === 'fulfilled') {
        setPlans(planResult.value.plans)
      } else {
        setPlans([])
        nextErrors.plans = sectionErrorMessage(planResult.reason, 'Nao foi possivel carregar os planos comerciais.')
        console.error('[ADMIN SERPRO] Falha ao carregar planos comerciais.', planResult.reason)
      }

      if (activityResult.status === 'fulfilled') {
        setActivity(activityResult.value)
      } else {
        setActivity({ ...blankActivity })
        nextErrors.activity = sectionErrorMessage(activityResult.reason, 'Nao foi possivel carregar custos, consumo e auditoria.')
        console.error('[ADMIN SERPRO] Falha ao carregar consumo e auditoria.', activityResult.reason)
      }
    } catch (loadError) {
      setContract({ ...blankContract })
      setCredentialStatus(null)
      setServices([])
      setPricing([])
      setOrganizations([])
      setPlans([])
      setActivity({ ...blankActivity })
      nextErrors.overview = 'Nao foi possivel carregar a visao geral do SERPRO.'
      console.error('[ADMIN SERPRO] Falha inesperada no carregamento.', loadError)
    } finally {
      setSectionErrors(nextErrors)
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(timer)
  }, [])

  async function handleEnvironmentChange(environment: SerproEnvironment) {
    const requestId = ++credentialRequestId.current
    setContract((current) => ({
      ...current,
      environment,
      // Empty sensitive fields mean preserve; switching environments never carries input across.
      consumerKey: '',
      consumerSecret: '',
      consumerSecretReference: '',
    }))
    setCredentialStatus(null)

    try {
      const response = await loadAdminSerproContract(environment)
      if (requestId !== credentialRequestId.current || response.credential.environment !== environment) return
      setCredentialStatus(response.credential)
      setSectionErrors((current) => {
        if (!current.contract) return current
        const next = { ...current }
        delete next.contract
        return next
      })
    } catch (credentialError) {
      if (requestId !== credentialRequestId.current) return
      setCredentialStatus(null)
      setSectionErrors((current) => ({
        ...current,
        contract: sectionErrorMessage(credentialError, `Nao foi possivel carregar a credencial de ${environment}.`),
      }))
      console.error(`[ADMIN SERPRO] Falha ao carregar credencial de ${environment}.`, credentialError)
    }
  }

  function updatePlan(nextPlan: SerproContractPlan) {
    setPlans((current) => current.map((plan) => plan.code === nextPlan.code ? nextPlan : plan))
  }

  async function handleSavePlan(plan: SerproContractPlan) {
    setMessage('')
    setActionError('')
    setSavingPlanCode(plan.code)
    try {
      const result = await saveAdminSerproPlan(plan)
      updatePlan(result.plan)
      setMessage(`Plano ${result.plan.commercialName} salvo.`)
    } catch (saveError) {
      console.error('[ADMIN SERPRO] Falha ao salvar plano.', saveError)
      setActionError(saveError instanceof Error ? saveError.message : 'Nao foi possivel salvar o plano.')
    } finally {
      setSavingPlanCode('')
    }
  }

  async function handleSaveContract() {
    setMessage('')
    setActionError('')
    setSaving(true)
    try {
      await saveAdminSerproContract(contract)
      setMessage('Contrato salvo com sucesso.')
      setContract((current) => ({
        ...current,
        consumerKey: '',
        consumerSecret: '',
        consumerSecretReference: '',
      }))
      await load()
    } catch (saveError) {
      console.error('[ADMIN SERPRO] Falha ao salvar contrato global.', saveError)
      setActionError(saveError instanceof Error ? saveError.message : 'Nao foi possivel salvar o contrato.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminLayout title="Integracao SERPRO">
      <div className="space-y-6">
        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.4em] text-indigo-600">Receita Federal</p>
          <h2 className="mt-2 text-3xl font-bold text-slate-950">Gestao SERPRO</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Administre contrato, planos, catalogo, escritorios e consumo sem expor credenciais ou misturar dados dos contadores.
          </p>
        </section>

        {message && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-700">{message}</div>}
        {actionError && <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700">{actionError}</div>}

        <nav aria-label="Secoes administrativas SERPRO" className="overflow-x-auto rounded-2xl bg-white p-2 shadow-sm ring-1 ring-slate-200">
          <div className="flex min-w-max gap-2" role="tablist">
            {tabs.map((tab) => (
              <button
                aria-selected={activeTab === tab.id}
                className={`rounded-xl px-4 py-3 text-sm font-semibold transition ${activeTab === tab.id ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </nav>

        {loading && <div className="rounded-2xl bg-white p-5 text-sm text-slate-500 ring-1 ring-slate-200">Carregando dados administrativos do SERPRO...</div>}

        {!loading && activeTab === 'overview' && (
          <section className="space-y-6" role="tabpanel">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <MetricCard label="Servicos ativos" value={String(totals.activeServices)} />
              <MetricCard label="Credencial global" value={totals.managedReady ? 'Configurada' : 'Pendente'} />
              <MetricCard label="Escritorios" value={String(totals.organizations)} />
              <MetricCard label="Precos" note="planos comerciais" value={String(totals.plans)} />
              <MetricCard label="Erros recentes" tone={totals.recentErrors > 0 ? 'warning' : 'default'} value={String(totals.recentErrors)} />
            </div>
            {Object.keys(sectionErrors).length > 0 && (
              <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
                <h3 className="font-bold text-amber-950">Algumas secoes exigem atencao</h3>
                <p className="mt-1 text-sm text-amber-800">Os dados disponiveis continuam acessiveis. Abra a aba correspondente para ver o detalhe.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {Object.entries(sectionErrors).map(([tab, error]) => (
                    <button className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-amber-900 ring-1 ring-amber-200" key={tab} onClick={() => setActiveTab(tab as AdminSerproTab)} type="button">{error}</button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {!loading && activeTab === 'contract' && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200" role="tabpanel">
            <SectionHeader description="Use somente credenciais oficiais. Segredos nao sao exibidos novamente depois de salvos." title="Contrato global CONT HUB" />
            <SectionError message={sectionErrors.contract} />
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <Input label="Nome do contrato" value={contract.name} onChange={(event) => setContract({ ...contract, name: event.target.value })} />
              <Input label="CNPJ do contrato" value={contract.contractCnpj} onChange={(event) => setContract({ ...contract, contractCnpj: event.target.value })} />
              <SelectField label="Ambiente" value={contract.environment} onChange={(value) => void handleEnvironmentChange(value as SerproEnvironment)} options={[['homologacao', 'Homologacao'], ['producao', 'Producao']]} />
              <SelectField label="Status" value={contract.status} onChange={(value) => setContract({ ...contract, status: value })} options={[['draft', 'Rascunho'], ['active', 'Ativo'], ['paused', 'Pausado'], ['blocked', 'Bloqueado']]} />
              <Input label="Nova Consumer Key (vazio preserva)" placeholder={credentialStatus?.consumerKeyConfigured ? 'Chave ja configurada neste ambiente' : ''} value={contract.consumerKey} onChange={(event) => setContract({ ...contract, consumerKey: event.target.value })} />
              <Input label="Novo Consumer Secret (vazio preserva)" placeholder={credentialStatus?.consumerSecretConfigured ? 'Segredo ja configurado neste ambiente' : ''} type="password" value={contract.consumerSecret} onChange={(event) => setContract({ ...contract, consumerSecret: event.target.value })} />
              <Input label="Nova referencia do segredo (vazio preserva)" value={contract.consumerSecretReference} onChange={(event) => setContract({ ...contract, consumerSecretReference: event.target.value })} />
              <label className="flex items-center gap-3 rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700"><input checked={contract.allowManagedMode} type="checkbox" onChange={(event) => setContract({ ...contract, allowManagedMode: event.target.checked })} />Permitir modo gerenciado</label>
            </div>
            <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
              Credencial de {contract.environment}: {credentialStatus
                ? `${credentialStatus.consumerKeyConfigured ? 'Consumer Key configurada' : 'Consumer Key pendente'}; ${credentialStatus.consumerSecretConfigured ? 'Consumer Secret configurado' : 'Consumer Secret pendente'}; ${credentialStatus.certificateConfigured ? 'certificado configurado' : 'certificado pendente'}.`
                : 'status indisponivel.'}
              {' '}Campos sensiveis vazios preservam os valores ja salvos e nunca removem credenciais.
            </p>
            <label className="mt-4 block text-sm font-medium text-slate-700">Observacoes<textarea className="mt-2 min-h-28 w-full rounded-2xl border border-slate-200 p-4 text-sm" value={contract.notes} onChange={(event) => setContract({ ...contract, notes: event.target.value })} /></label>
            <Button className="mt-5" isLoading={saving} onClick={handleSaveContract}>Salvar contrato</Button>
          </section>
        )}

        {!loading && activeTab === 'plans' && (
          <section role="tabpanel">
            <SectionError message={sectionErrors.plans} />
            <AdminSerproPlansPanel plans={plans} savingCode={savingPlanCode} services={services} onChange={updatePlan} onSave={handleSavePlan} />
          </section>
        )}

        {!loading && activeTab === 'catalog' && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200" role="tabpanel">
            <SectionHeader description="Servicos Receita Federal/SERPRO cadastrados na plataforma." title="Catalogo de servicos" />
            <SectionError message={sectionErrors.catalog} />
            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {services.map((service) => <article className="rounded-2xl border border-slate-200 p-5" key={service.id}><div className="flex items-start justify-between gap-3"><div><p className="font-bold text-slate-900">{service.name}</p><p className="mt-1 text-xs uppercase tracking-wide text-slate-400">{service.category}</p></div><StatusBadge active={service.status === 'active'} label={service.status} /></div><p className="mt-4 text-sm leading-6 text-slate-600">{service.description || 'Sem descricao cadastrada.'}</p></article>)}
            </div>
            {services.length === 0 && !sectionErrors.catalog && <EmptyState>Nenhum servico cadastrado ainda.</EmptyState>}
          </section>
        )}

        {!loading && activeTab === 'organizations' && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200" role="tabpanel">
            <SectionHeader description="Escritorios vinculados ao modo gerenciado do CONT HUB." title="Escritorios habilitados" />
            <SectionError message={sectionErrors.organizations} />
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {managedOrganizations.map((organization) => {
                const settings = organizationSettings(organization)
                return <article className="rounded-2xl border border-slate-200 p-5" key={String(organization.id)}><div className="flex items-start justify-between gap-4"><div><p className="font-bold text-slate-950">{rowText(organization, 'name')}</p><p className="mt-1 text-sm text-slate-500">CNPJ: {rowText(organization, 'cnpj')}</p></div><StatusBadge active={String(settings?.status ?? '') === 'active'} label={rowText(settings ?? {}, 'status')} /></div><dl className="mt-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-400">Plano</dt><dd className="font-semibold text-slate-700">{rowText(settings ?? {}, 'plan_code', 'planCode')}</dd></div><div><dt className="text-slate-400">Ambiente</dt><dd className="font-semibold text-slate-700">{rowText(settings ?? {}, 'environment')}</dd></div></dl></article>
              })}
            </div>
            {managedOrganizations.length === 0 && !sectionErrors.organizations && <EmptyState>Nenhum escritorio habilitado ainda.</EmptyState>}
          </section>
        )}

        {!loading && activeTab === 'activity' && (
          <section className="space-y-6" role="tabpanel">
            <SectionError message={sectionErrors.activity} />
            <div className="grid gap-4 md:grid-cols-3"><MetricCard label="Custos cadastrados" value={String(pricing.length)} /><MetricCard label="Registros de consumo" value={String(activity.usage.length)} /><MetricCard label="Eventos de auditoria" value={String(activity.auditLogs.length)} /></div>
            <DataPanel title="Custos por servico" empty="Nenhum custo por servico cadastrado ainda." hasContent={pricing.length > 0}>{pricing.slice(0, 20).map((item) => <div className="grid gap-2 rounded-2xl border border-slate-200 p-4 text-sm sm:grid-cols-4" key={`${item.serviceId}-${item.environment}`}><strong>{item.serviceId}</strong><span>{item.environment}</span><span>Custo {money(item.providerCost)}</span><span>Venda {money(item.salePrice)}</span></div>)}</DataPanel>
            <DataPanel title="Consumo recente" empty="Nenhum consumo registrado ainda." hasContent={activity.usage.length > 0}>{activity.usage.slice(0, 20).map((item) => <div className="grid gap-2 rounded-2xl border border-slate-200 p-4 text-sm sm:grid-cols-4" key={item.id}><strong>{item.service_id || 'Nao informado'}</strong><span>{item.organization_id || 'Nao informado'}</span><span>Quantidade {item.quantity}</span><span>{formatDate(item.created_at || item.usage_date)}</span></div>)}</DataPanel>
            <DataPanel title="Requisicoes e logs" empty="Nenhuma requisicao ou evento de auditoria registrado ainda." hasContent={activity.requests.length > 0 || activity.auditLogs.length > 0}>{activity.requests.slice(0, 15).map((item) => <div className="grid gap-2 rounded-2xl border border-slate-200 p-4 text-sm sm:grid-cols-4" key={item.id}><strong>{item.service_id || 'Nao informado'}</strong><span>{item.status || 'Nao informado'}</span><span>{item.provider_status || 'Nao informado'}</span><span>{formatDate(item.created_at)}</span></div>)}{activity.auditLogs.slice(0, 15).map((item) => <div className="grid gap-2 rounded-2xl border border-slate-200 p-4 text-sm sm:grid-cols-3" key={item.id}><strong>{item.event_type || 'Nao informado'}</strong><span>{item.entity_type || 'Nao informado'}</span><span>{formatDate(item.created_at)}</span></div>)}</DataPanel>
          </section>
        )}
      </div>
    </AdminLayout>
  )
}

function MetricCard({ label, note, tone = 'default', value }: { label: string; note?: string; tone?: 'default' | 'warning'; value: string }) {
  return <div className={`rounded-3xl p-6 shadow-sm ring-1 ${tone === 'warning' ? 'bg-amber-50 ring-amber-200' : 'bg-white ring-slate-200'}`}><p className="text-sm text-slate-500">{label}</p><p className="mt-3 text-3xl font-bold text-slate-950">{value}</p>{note && <p className="mt-1 text-xs text-slate-400">{note}</p>}</div>
}

function SectionHeader({ description, title }: { description: string; title: string }) {
  return <div><h3 className="text-xl font-bold text-slate-950">{title}</h3><p className="mt-1 text-sm text-slate-500">{description}</p></div>
}

function SectionError({ message }: { message?: string }) {
  return message ? <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{message} Consulte o console tecnico.</div> : null
}

function EmptyState({ children }: { children: string }) {
  return <p className="mt-6 rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-500">{children}</p>
}

function StatusBadge({ active, label }: { active: boolean; label: string }) {
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{label}</span>
}

function SelectField({ label, onChange, options, value }: { label: string; onChange: (value: string) => void; options: Array<[string, string]>; value: string }) {
  return <label className="space-y-2 text-sm font-medium text-slate-700">{label}<select className="h-12 w-full rounded-xl border border-slate-200 px-4" value={value} onChange={(event) => onChange(event.target.value)}>{options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}</select></label>
}

function DataPanel({ children, empty, hasContent, title }: { children: React.ReactNode; empty: string; hasContent: boolean; title: string }) {
  return <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200"><h3 className="text-lg font-bold text-slate-950">{title}</h3><div className="mt-5 space-y-3">{hasContent ? children : <EmptyState>{empty}</EmptyState>}</div></section>
}
