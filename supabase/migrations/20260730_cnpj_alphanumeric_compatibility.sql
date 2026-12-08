-- CONT HUB - fundacao aditiva para CNPJ alfanumerico.
-- NAO EXECUTADA. Validar primeiro com o diagnostico local correspondente.
--
-- Referencia: Receita Federal, Manual de Calculo do DV do CNPJ Alfanumerico.
-- Formato canonico: 12 caracteres [A-Z0-9] + 2 digitos verificadores.
-- Esta migration nao faz backfill, nao altera historico e nao cria indice unico.

create or replace function public.normalize_br_cnpj(input_value text)
returns text
language plpgsql
immutable
as $$
declare
  normalized text;
begin
  if input_value is null then
    raise exception using errcode = '22004', message = 'CNPJ nao pode ser nulo para normalizacao.';
  end if;
  if btrim(input_value) = '' then
    return '';
  end if;
  normalized := upper(trim(input_value));
  normalized := regexp_replace(normalized, '[./[:space:]-]', '', 'g');

  if normalized !~ '^[A-Z0-9]{12}[0-9]{2}$' then
    raise exception using
      errcode = '22023',
      message = 'CNPJ deve conter 12 caracteres alfanumericos e 2 digitos verificadores numericos.';
  end if;

  return normalized;
end;
$$;

create or replace function public.is_valid_br_cnpj(input_value text)
returns boolean
language plpgsql
immutable
as $$
declare
  normalized text;
  first_sum integer := 0;
  second_sum integer := 0;
  first_digit integer;
  second_digit integer;
  first_weights integer[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  second_weights integer[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  position integer;
begin
  if input_value is null or btrim(input_value) = '' then
    return false;
  end if;

  begin
    normalized := public.normalize_br_cnpj(input_value);
  exception when sqlstate '22023' then
    return false;
  end;

  if normalized ~ '^([0-9])\1{13}$' then
    return false;
  end if;

  for position in 1..12 loop
    first_sum := first_sum
      + (ascii(substr(normalized, position, 1)) - 48) * first_weights[position];
  end loop;
  first_digit := case when first_sum % 11 < 2 then 0 else 11 - first_sum % 11 end;

  for position in 1..12 loop
    second_sum := second_sum
      + (ascii(substr(normalized, position, 1)) - 48) * second_weights[position];
  end loop;
  second_sum := second_sum + first_digit * second_weights[13];
  second_digit := case when second_sum % 11 < 2 then 0 else 11 - second_sum % 11 end;

  return substr(normalized, 13, 2) = first_digit::text || second_digit::text;
end;
$$;

create or replace function public.format_br_cnpj(input_value text)
returns text
language plpgsql
immutable
strict
as $$
declare
  normalized text;
begin
  if input_value is null then
    return null;
  end if;
  if btrim(input_value) = '' then
    return '';
  end if;
  normalized := public.normalize_br_cnpj(input_value);
  return substr(normalized, 1, 2) || '.'
    || substr(normalized, 3, 3) || '.'
    || substr(normalized, 6, 3) || '/'
    || substr(normalized, 9, 4) || '-'
    || substr(normalized, 13, 2);
end;
$$;

comment on function public.normalize_br_cnpj(text) is
  'Normaliza CNPJ numerico ou alfanumerico removendo apenas pontuacao de apresentacao e convertendo letras para maiusculas.';

comment on function public.is_valid_br_cnpj(text) is
  'Valida os dois DVs numericos do CNPJ com ASCII-48, modulo 11 e pesos oficiais.';

comment on function public.format_br_cnpj(text) is
  'Formata CNPJ sem remover letras. Substitui de forma compativel a implementacao legada somente numerica.';

-- Rollback operacional completo (nao executar automaticamente):
-- supabase/migrations/rollback/20260730_cnpj_alphanumeric_compatibility_rollback.sql
-- O rollback usa DROP FUNCTION ... RESTRICT; executar antes o diagnostico de
-- dependencias, pois consumidores novos fazem o DROP falhar deliberadamente.

notify pgrst, 'reload schema';
