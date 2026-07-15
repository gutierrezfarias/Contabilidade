import { useState } from 'react'
import type { SerproContractPlan, SerproService } from '../../types/serpro'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'

type Props = {
  plans: SerproContractPlan[]
  savingCode: string
  services: SerproService[]
  onChange: (plan: SerproContractPlan) => void
  onSave: (plan: SerproContractPlan) => Promise<void> | void
}

function money(value: number) {
  return new Intl.NumberFormat('pt-BR', { currency: 'BRL', style: 'currency' }).format(value || 0)
}

export function AdminSerproPlansPanel({ plans, savingCode, services, onChange, onSave }: Props) {
  const [editingCode, setEditingCode] = useState('')

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-indigo-600">Planos comerciais</p>
        <h3 className="mt-2 text-xl font-bold text-slate-950">Precos e margem</h3>
        <p className="mt-1 text-sm text-slate-500">Edite um plano por vez. Alteracoes nao modificam credenciais existentes.</p>
      </div>

      <div className="mt-6 space-y-4">
        {plans.map((plan) => {
          const editing = editingCode === plan.code
          return (
            <article className={`rounded-2xl border p-5 ${editing ? 'border-indigo-300 bg-indigo-50/30' : 'border-slate-200'}`} key={plan.code}>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-slate-950">{plan.commercialName}</h4>
                    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${plan.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{plan.active ? 'Ativo' : 'Inativo'}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">{plan.code} · {money(plan.monthlyPrice)} · limite {plan.defaultDailyLimit}/dia</p>
                </div>
                <button className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50" onClick={() => setEditingCode(editing ? '' : plan.code)} type="button">{editing ? 'Fechar' : 'Editar'}</button>
              </div>

              {editing && (
                <div className="mt-6 border-t border-slate-200 pt-6">
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <Input label="Nome comercial" value={plan.commercialName} onChange={(event) => onChange({ ...plan, commercialName: event.target.value })} />
                    <Input label="Valor mensal" min="0" step="0.01" type="number" value={plan.monthlyPrice} onChange={(event) => onChange({ ...plan, monthlyPrice: Number(event.target.value) })} />
                    <Input label="Limite diario padrao" min="0" type="number" value={plan.defaultDailyLimit} onChange={(event) => onChange({ ...plan, defaultDailyLimit: Number(event.target.value) })} />
                    <Input label="Ordem" type="number" value={plan.displayOrder} onChange={(event) => onChange({ ...plan, displayOrder: Number(event.target.value) })} />
                    {plan.code === 'cont_hub_local_agent' && <Input label="URL do instalador" value={plan.installerUrl} onChange={(event) => onChange({ ...plan, installerUrl: event.target.value })} />}
                  </div>
                  <label className="mt-4 block text-sm font-medium text-slate-700">Descricao<textarea className="mt-2 min-h-24 w-full rounded-2xl border border-slate-200 p-4 text-sm" value={plan.description} onChange={(event) => onChange({ ...plan, description: event.target.value })} /></label>

                  <div className="mt-4">
                    <p className="text-sm font-semibold text-slate-700">Servicos permitidos</p>
                    {services.length > 0 ? <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{services.map((service) => <label className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200" key={service.id}><input checked={plan.allowedServiceIds.includes(service.id)} type="checkbox" onChange={(event) => onChange({ ...plan, allowedServiceIds: event.target.checked ? [...plan.allowedServiceIds, service.id] : plan.allowedServiceIds.filter((id) => id !== service.id) })} />{service.name}</label>)}</div> : <p className="mt-3 text-sm text-slate-500">O catalogo ainda nao possui servicos para vincular.</p>}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-4 text-sm font-semibold text-slate-700">
                    <Check label="Plano ativo" checked={plan.active} onChange={(checked) => onChange({ ...plan, active: checked })} />
                    <Check label="Permite fallback" checked={plan.allowsFallback} onChange={(checked) => onChange({ ...plan, allowsFallback: checked })} />
                    <Check label="Homologacao" checked={plan.allowsHomologation} onChange={(checked) => onChange({ ...plan, allowsHomologation: checked })} />
                    <Check label="Producao" checked={plan.allowsProduction} onChange={(checked) => onChange({ ...plan, allowsProduction: checked })} />
                  </div>
                  <Button className="mt-5" isLoading={savingCode === plan.code} onClick={() => onSave(plan)}>Salvar plano</Button>
                </div>
              )}
            </article>
          )
        })}
        {plans.length === 0 && <p className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-500">Nenhum plano comercial carregado.</p>}
      </div>
    </section>
  )
}

function Check({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return <label className="flex items-center gap-2"><input checked={checked} type="checkbox" onChange={(event) => onChange(event.target.checked)} />{label}</label>
}
