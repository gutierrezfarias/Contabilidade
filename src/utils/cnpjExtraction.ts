import { formatCnpj, isValidCnpj, normalizeCnpj } from './fiscalIdentifiers.ts'

const CNPJ_TEXT_PATTERN = /\b[A-Z0-9]{2}\.?[A-Z0-9]{3}\.?[A-Z0-9]{3}\/?[A-Z0-9]{4}-?\d{2}\b/gi

export function findCnpjsInText(text: string) {
  return Array.from(
    new Set(
      (text.match(CNPJ_TEXT_PATTERN) ?? [])
        .map((value) => normalizeCnpj(value))
        .filter(isValidCnpj),
    ),
  )
}

export function cnpjReadVariants(value: string | undefined) {
  let canonical: string
  try {
    canonical = normalizeCnpj(value ?? '')
  } catch {
    return []
  }
  if (!canonical) return []
  const variants = new Set([canonical, canonical.toLowerCase()])
  if (isValidCnpj(canonical)) {
    const formatted = formatCnpj(canonical)
    variants.add(formatted)
    variants.add(formatted.toLowerCase())
  }
  return [...variants]
}
