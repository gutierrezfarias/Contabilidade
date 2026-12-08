\set ON_ERROR_STOP on
-- ROLLBACK OPERACIONAL. NAO EXECUTAR AUTOMATICAMENTE.
-- Execute antes o diagnostico read-only de dependencias e revise o resultado.
begin;

-- Versao anterior exata, introduzida por 20260528 e repetida por 20260529.
-- A definicao anterior nao possuia COMMENT; por isso o comentario e removido.
create or replace function public.format_br_cnpj(input_value text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  digits := regexp_replace(coalesce(input_value, ''), '\D', '', 'g');
  if length(digits) = 14 then
    return regexp_replace(digits, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5');
  end if;
  return coalesce(input_value, '');
end;
$$;

comment on function public.format_br_cnpj(text) is null;

-- RESTRICT e intencional: dependencias descobertas depois da migration devem
-- interromper o rollback para revisao humana. CASCADE nao e seguro aqui.
drop function if exists public.is_valid_br_cnpj(text) restrict;
drop function if exists public.normalize_br_cnpj(text) restrict;

notify pgrst, 'reload schema';
commit;
