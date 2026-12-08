import type { AdminClient } from '../types/adminClients.ts'
import { isValidCnpj, normalizeCnpj } from './fiscalIdentifiers.ts'

export function prepareAdminClientForSave(client: AdminClient): AdminClient {
  const rawCnpj = client.cnpj.trim()
  if (!rawCnpj) return { ...client, cnpj: '' }

  let canonicalCnpj: string
  try {
    canonicalCnpj = normalizeCnpj(rawCnpj)
  } catch {
    throw new Error('Informe um CNPJ valido, usando apenas letras, numeros e pontuacao de apresentacao.')
  }
  if (!isValidCnpj(canonicalCnpj)) {
    throw new Error('Informe um CNPJ completo e com digitos verificadores validos.')
  }
  return { ...client, cnpj: canonicalCnpj }
}
