import { supabase } from './supabase'
import type {
  SerproAdminActivity,
  SerproAdminCredentialStatus,
  SerproContractPlan,
  SerproEnvironment,
  SerproPairingKeyResult,
  SerproPlanCode,
  SerproSettings,
  SerproSettingsResponse,
  SerproService,
  SerproPricing,
} from '../types/serpro'

type ApiResult = {
  error?: string
  ok?: boolean
}

const SERPRO_PLATFORM_CONTRACT_ID = '00000000-0000-0000-0000-00000000f001'

type AdminSerproContractResponse = {
  credential: SerproAdminCredentialStatus
  contract: Record<string, unknown>
  ok: boolean
}

class SerproApiError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null) {
    super(message)
    this.name = 'SerproApiError'
    this.status = status
  }

  get fallbackEligible() {
    return this.status === null || this.status === 404 || this.status >= 500
  }
}

export function shouldUseAdminSerproFallback(error: unknown) {
  return error instanceof SerproApiError && error.fallbackEligible
}

async function getAccessToken() {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) {
    throw new Error('Entre novamente para acessar as configuracoes Serpro.')
  }
  return token
}

async function requestSerpro<T>(path: string, options: RequestInit = {}) {
  const token = await getAccessToken()
  let response: Response
  try {
    response = await fetch(`/api/dfe/${path.replace(/^\/+/, '')}`, {
      ...options,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        ...options.headers,
      },
    })
  } catch {
    throw new SerproApiError(
      'Nao foi possivel conectar ao backend SERPRO. Verifique a conexao e tente novamente.',
      null,
    )
  }
  const result = (await response.json().catch(() => ({}))) as T & ApiResult

  if (!response.ok || result.ok === false) {
    console.error('[SERPRO API]', {
      error: result.error ?? 'Resposta sem detalhe tecnico.',
      method: options.method ?? 'GET',
      path,
      requestId: response.headers.get('x-request-id') ?? response.headers.get('trace-id') ?? '',
      status: response.status,
    })
    const fallbackByStatus: Record<number, string> = {
      401: 'Sua sessao expirou. Entre novamente para acessar o SERPRO.',
      403: 'Seu usuario nao possui permissao administrativa para esta operacao.',
      404: 'O endpoint SERPRO ainda nao esta disponivel no backend publicado.',
      422: 'Os dados enviados para o SERPRO sao invalidos. Revise os campos.',
      500: 'O backend SERPRO encontrou um erro. Consulte os logs tecnicos.',
      502: 'O backend fiscal esta temporariamente indisponivel.',
      503: 'O servico SERPRO esta temporariamente indisponivel.',
    }
    const message = response.status === 401 || response.status === 403
      ? fallbackByStatus[response.status]
      : result.error ?? fallbackByStatus[response.status] ?? `Nao foi possivel executar a operacao SERPRO (HTTP ${response.status}).`
    const safeMessage = message.includes('schema cache') || message.includes('does not exist') || message.includes('relation')
      ? 'As estruturas SERPRO ainda nao estao disponiveis no ambiente configurado.'
      : message
    throw new SerproApiError(
      safeMessage,
      response.status,
    )
  }

  return result
}

export function loadSerproSettings(organizationId: string) {
  const search = new URLSearchParams({ organizationId })
  return requestSerpro<SerproSettingsResponse>(`serpro/settings?${search.toString()}`)
}

export function saveSerproSettings(input: SerproSettings) {
  return requestSerpro<{ ok: boolean; settings: SerproSettings }>('serpro/settings', {
    body: JSON.stringify(input),
    method: 'PUT',
  })
}

async function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Nao foi possivel ler o arquivo.'))
    reader.readAsDataURL(file)
  })
}

export async function previewManualRevenueImport(organizationId: string, files: File[]) {
  const payloadFiles = await Promise.all(
    files.map(async (file) => ({
      base64Data: await fileToBase64(file),
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
    })),
  )

  return requestSerpro<{
    items: Array<Record<string, unknown>>
    message: string
    ok: boolean
  }>('revenue/manual-import/preview', {
    body: JSON.stringify({ files: payloadFiles, organizationId }),
    method: 'POST',
  })
}

export async function confirmManualRevenueImport(
  organizationId: string,
  files: File[],
  items: Array<Record<string, unknown>>,
) {
  const filesByName = new Map(files.map((file) => [file.name, file]))
  const payloadItems = await Promise.all(
    items.map(async (item) => {
      const itemFileName = String(item.fileName ?? '')
      const sourceFileName = itemFileName.includes('::') ? itemFileName.split('::')[0] : itemFileName
      const file = filesByName.get(sourceFileName)
      return {
        ...item,
        base64Data: file ? await fileToBase64(file) : '',
        fileName: itemFileName,
        mimeType: String(item.mimeType ?? file?.type ?? 'application/octet-stream'),
      }
    }),
  )

  return requestSerpro<{
    batchId: string
    duplicateCount: number
    errorCount: number
    ignoredCount: number
    importedCount: number
    message: string
    ok: boolean
  }>('revenue/manual-import/confirm', {
    body: JSON.stringify({ items: payloadItems, organizationId }),
    method: 'POST',
  })
}

export function saveSerproDirectCredential(input: {
  certificateId?: string
  consumerKey: string
  consumerSecret: string
  consumerSecretReference: string
  contractCnpj: string
  environment: string
  organizationId: string
  status: string
}) {
  return requestSerpro('serpro/direct-credentials', {
    body: JSON.stringify(input),
    method: 'POST',
  })
}

export function saveSerproOrganizationService(input: {
  billingModeOverride?: string
  customSalePrice?: number
  enabled: boolean
  exempt: boolean
  monthlyLimit: number
  organizationId: string
  serviceId: string
}) {
  return requestSerpro(`serpro/services/${encodeURIComponent(input.serviceId)}`, {
    body: JSON.stringify(input),
    method: 'PUT',
  })
}

export function testSerproSettings(settings: SerproSettings) {
  return requestSerpro<{
    billingMode: string
    message: string
    ok: boolean
    status: string
  }>('serpro/test', {
    body: JSON.stringify(settings),
    method: 'POST',
  })
}

export function loadAdminSerproStatus() {
  return requestSerpro('admin/serpro/status')
}

export function loadAdminSerproContract(environment?: SerproEnvironment) {
  return loadAdminSerproContractWithFallback(environment)
}

async function loadAdminSerproContractWithFallback(environment?: SerproEnvironment): Promise<AdminSerproContractResponse> {
  const search = environment ? `?${new URLSearchParams({ environment }).toString()}` : ''
  try {
    const response = await requestSerpro<{
      credential: Record<string, unknown>
      contract: Record<string, unknown>
      ok: boolean
    }>(`admin/serpro/contract${search}`)
    const selectedEnvironment = normalizeSerproEnvironment(
      environment ?? response.credential.environment ?? response.contract.environment,
    )
    return {
      contract: response.contract,
      credential: mapAdminCredentialStatus(response.credential, selectedEnvironment),
      ok: response.ok,
    }
  } catch (backendError) {
    if (!shouldUseAdminSerproFallback(backendError)) throw backendError
    console.warn('[SERPRO API] Usando leitura RLS do contrato global.', backendError)
    const { data: contracts, error: contractError } = await supabase
      .from('serpro_platform_contracts')
      .select('id, name, contract_cnpj, environment, status, allow_managed_mode, notes, updated_at')
      .eq('id', SERPRO_PLATFORM_CONTRACT_ID)
      .limit(1)
    if (contractError) {
      logSupabaseReadError('contrato global', contractError)
      throw backendError
    }

    const contract = ((contracts ?? [])[0] ?? {}) as Record<string, unknown>
    const selectedEnvironment = normalizeSerproEnvironment(environment ?? contract.environment)
    const contractId = SERPRO_PLATFORM_CONTRACT_ID

    const [statusResult, consumerKeyResult, certificateResult] = await Promise.all([
      supabase
        .from('serpro_platform_credentials')
        .select('environment, status, consumer_secret_configured, last_test_status, last_test_message')
        .eq('contract_id', contractId)
        .eq('environment', selectedEnvironment)
        .limit(1),
      supabase
        .from('serpro_platform_credentials')
        .select('id', { count: 'exact', head: true })
        .eq('contract_id', contractId)
        .eq('environment', selectedEnvironment)
        .neq('consumer_key', ''),
      supabase
        .from('serpro_platform_credentials')
        .select('id', { count: 'exact', head: true })
        .eq('contract_id', contractId)
        .eq('environment', selectedEnvironment)
        .not('certificate_id', 'is', null),
    ])
    const credentialError = statusResult.error ?? consumerKeyResult.error ?? certificateResult.error
    if (credentialError) {
      logSupabaseReadError('status sanitizado da credencial global', credentialError)
      throw backendError
    }

    return {
      credential: mapAdminCredentialStatus(
        ((statusResult.data ?? [])[0] ?? {}) as Record<string, unknown>,
        selectedEnvironment,
        (consumerKeyResult.count ?? 0) > 0,
        (certificateResult.count ?? 0) > 0,
      ),
      contract,
      ok: true,
    }
  }
}

export function saveAdminSerproContract(input: Record<string, unknown>) {
  return requestSerpro('admin/serpro/contract', {
    body: JSON.stringify(input),
    method: 'PUT',
  })
}

export function loadAdminSerproCatalog() {
  return loadAdminSerproCatalogWithFallback()
}

async function loadAdminSerproCatalogWithFallback() {
  try {
    return await requestSerpro<{ ok: boolean; services: SerproService[] }>('admin/serpro/catalog')
  } catch (backendError) {
    if (!shouldUseAdminSerproFallback(backendError)) throw backendError
    console.warn('[SERPRO API] Usando leitura RLS do catalogo.', backendError)
    const { data, error } = await supabase.from('serpro_service_catalog').select('*').order('category').order('name')
    if (error) {
      logSupabaseReadError('catalogo', error)
      throw backendError
    }
    const rows = (data ?? []) as Array<Record<string, unknown>>
    return { ok: true, services: rows.map(mapServiceRow) }
  }
}

export function loadAdminSerproPricing() {
  return loadAdminSerproPricingWithFallback()
}

async function loadAdminSerproPricingWithFallback() {
  try {
    return await requestSerpro<{ ok: boolean; pricing: SerproPricing[] }>('admin/serpro/pricing')
  } catch (backendError) {
    if (!shouldUseAdminSerproFallback(backendError)) throw backendError
    console.warn('[SERPRO API] Usando leitura RLS dos custos por servico.', backendError)
    const { data, error } = await supabase.from('serpro_service_pricing').select('*').eq('active', true).order('service_id')
    if (error) {
      logSupabaseReadError('custos por servico', error)
      throw backendError
    }
    const rows = (data ?? []) as Array<Record<string, unknown>>
    return {
      ok: true,
      pricing: rows.map((row) => ({
        active: Boolean(row.active),
        environment: String(row.environment ?? 'producao') as SerproPricing['environment'],
        marginAmount: Number(row.margin_amount ?? 0),
        providerCost: Number(row.provider_cost ?? 0),
        salePrice: Number(row.sale_price ?? 0),
        serviceId: String(row.service_id ?? ''),
      })),
    }
  }
}

export function loadAdminSerproOrganizations() {
  return loadAdminSerproOrganizationsWithFallback()
}

async function loadAdminSerproOrganizationsWithFallback() {
  try {
    return await requestSerpro<{ ok: boolean; organizations: Array<Record<string, unknown>> }>('admin/serpro/organizations')
  } catch (backendError) {
    if (!shouldUseAdminSerproFallback(backendError)) throw backendError
    console.warn('[SERPRO API] Usando leitura RLS dos escritorios.', backendError)
    const [{ data: organizations, error: organizationError }, { data: settings, error: settingsError }] = await Promise.all([
      supabase.from('organizations').select('id, name, cnpj, active, created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('serpro_organization_settings').select('organization_id, plan_code, access_mode, status, managed_mode_enabled, direct_mode_enabled, environment, updated_at'),
    ])
    const readError = organizationError ?? settingsError
    if (readError) {
      logSupabaseReadError('escritorios', readError)
      throw backendError
    }
    const settingByOrganization = new Map(
      ((settings ?? []) as Array<Record<string, unknown>>).map((item) => [String(item.organization_id), item]),
    )
    return {
      ok: true,
      organizations: ((organizations ?? []) as Array<Record<string, unknown>>).map((organization) => ({
        ...organization,
        serproSettings: settingByOrganization.get(String(organization.id)) ?? null,
      })),
    }
  }
}

export function loadAdminSerproPlans() {
  return loadAdminSerproPlansWithFallback()
}

async function loadAdminSerproPlansWithFallback() {
  try {
    return await requestSerpro<{ ok: boolean; plans: SerproContractPlan[] }>('admin/serpro/plans')
  } catch (backendError) {
    if (!shouldUseAdminSerproFallback(backendError)) throw backendError
    console.warn('[SERPRO API] Usando leitura RLS dos planos porque o endpoint do backend falhou.', backendError)
    const { data, error } = await supabase
      .from('serpro_contract_plans')
      .select('code, commercial_name, monthly_price, description, active, allowed_service_ids, default_daily_limit, allows_fallback, allows_homologation, allows_production, display_order, installer_url')
      .order('display_order', { ascending: true })

    if (error) {
      console.error('[SERPRO SUPABASE] Falha ao carregar planos comerciais.', {
        code: error.code,
        details: error.details,
        hint: error.hint,
        message: error.message,
      })
      throw backendError
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>
    return {
      ok: true,
      plans: rows.map((row) => ({
        active: Boolean(row.active),
        allowedServiceIds: Array.isArray(row.allowed_service_ids)
          ? row.allowed_service_ids.map((value) => String(value))
          : [],
        allowsFallback: Boolean(row.allows_fallback),
        allowsHomologation: Boolean(row.allows_homologation),
        allowsProduction: Boolean(row.allows_production),
        code: String(row.code) as SerproPlanCode,
        commercialName: String(row.commercial_name ?? ''),
        defaultDailyLimit: Number(row.default_daily_limit ?? 0),
        description: String(row.description ?? ''),
        displayOrder: Number(row.display_order ?? 0),
        installerUrl: String(row.installer_url ?? ''),
        monthlyPrice: Number(row.monthly_price ?? 0),
      })),
    }
  }
}

export function loadAdminSerproActivity() {
  // Activity has no safe direct fallback: the backend enforces the global admin scope.
  return requestSerpro<SerproAdminActivity & { ok: boolean }>('admin/serpro/activity')
}

function mapServiceRow(row: Record<string, unknown>): SerproService {
  return {
    category: String(row.category ?? ''),
    consumesCredit: Boolean(row.consumes_credit),
    description: String(row.description ?? ''),
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    officialProduct: String(row.official_product ?? ''),
    requiresAuthorization: Boolean(row.requires_authorization),
    requiresCertificate: Boolean(row.requires_certificate),
    status: String(row.status ?? 'draft') as SerproService['status'],
    supportsDirectMode: Boolean(row.supports_direct_mode),
    supportsLocalAgent: Boolean(row.supports_local_agent),
    supportsManagedMode: Boolean(row.supports_managed_mode),
    supportsManualImport: Boolean(row.supports_manual_import),
  }
}

function mapAdminCredentialStatus(
  row: Record<string, unknown>,
  environment: SerproEnvironment,
  consumerKeyConfigured = Boolean(row.consumerKeyConfigured ?? row.consumer_key_configured),
  certificateConfigured = Boolean(row.certificateConfigured ?? row.certificate_configured),
): SerproAdminCredentialStatus {
  return {
    available: true,
    certificateConfigured,
    consumerKeyConfigured,
    consumerSecretConfigured: Boolean(row.consumerSecretConfigured ?? row.consumer_secret_configured),
    environment,
    lastTestMessage: String(row.lastTestMessage ?? row.last_test_message ?? ''),
    lastTestStatus: String(row.lastTestStatus ?? row.last_test_status ?? ''),
    status: String(row.status ?? 'draft') as SerproAdminCredentialStatus['status'],
  }
}

function normalizeSerproEnvironment(value: unknown): SerproEnvironment {
  return String(value ?? '').trim().toLowerCase() === 'producao' ? 'producao' : 'homologacao'
}

function logSupabaseReadError(section: string, error: { code?: string; details?: string; hint?: string; message: string }) {
  console.error(`[SERPRO SUPABASE] Falha ao carregar ${section}.`, {
    code: error.code,
    details: error.details,
    hint: error.hint,
    message: error.message,
  })
}

export function saveAdminSerproPlan(plan: SerproContractPlan) {
  return requestSerpro<{ ok: boolean; plan: SerproContractPlan }>(
    `admin/serpro/plans/${encodeURIComponent(plan.code)}`,
    {
      body: JSON.stringify(plan),
      method: 'PUT',
    },
  )
}

export function renewSerproLocalAgentPairingKey(organizationId: string) {
  return requestSerpro<SerproPairingKeyResult>('serpro/local-agent/pairing-key', {
    body: JSON.stringify({ organizationId }),
    method: 'POST',
  })
}

export function createRevenueRequest(input: {
  authorizationId?: string
  certificateId?: string
  clientId?: string
  cnpj?: string
  organizationId: string
  payload: Record<string, unknown>
  serviceId: string
}) {
  return requestSerpro('revenue/requests', {
    body: JSON.stringify(input),
    method: 'POST',
  })
}
