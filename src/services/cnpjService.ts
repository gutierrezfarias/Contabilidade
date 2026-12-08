import { isNumericCnpj, isValidCnpj, normalizeCnpj } from '../utils/fiscalIdentifiers.ts'

export type CnpjApiResponse = Record<string, unknown>

export async function consultPublicCnpj(value: string): Promise<CnpjApiResponse> {
  let cnpjCanonical: string
  try {
    cnpjCanonical = normalizeCnpj(value)
  } catch {
    throw new Error('CNPJ invalido.')
  }
  if (!isValidCnpj(cnpjCanonical)) {
    throw new Error('CNPJ invalido.')
  }
  if (!isNumericCnpj(cnpjCanonical)) {
    throw new Error('O provedor CNPJ.ws ainda nao foi homologado para CNPJ alfanumerico.')
  }

  try {
    const response = await fetch(`https://publica.cnpj.ws/cnpj/${cnpjCanonical}`)

    if (response.status === 404) {
      throw new Error('CNPJ nao encontrado.')
    }

    if (response.status === 429) {
      throw new Error('Limite de requisicoes atingido. Aguarde um pouco e tente novamente.')
    }

    if (!response.ok) {
      throw new Error('Erro inesperado ao consultar a API publica.')
    }

    return (await response.json()) as CnpjApiResponse
  } catch (error: unknown) {
    if (error instanceof Error && error.message !== 'Failed to fetch') {
      throw error
    }

    throw new Error('Erro de conexao ao consultar o CNPJ.', { cause: error })
  }
}
