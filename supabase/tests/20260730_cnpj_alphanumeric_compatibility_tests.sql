\set ON_ERROR_STOP on
-- Executar somente com psql em PostgreSQL local/descartavel, depois de carregar
-- a migration. Nao depende de dados reais e nao deixa objetos permanentes.
begin;

do $$
begin
  assert public.normalize_br_cnpj('12.ABC.345/01DE-35') = '12ABC34501DE35';
  assert public.normalize_br_cnpj('12.abc.345/01de-35') = '12ABC34501DE35';
  assert public.normalize_br_cnpj('48.013.461/0001-25') = '48013461000125';
  assert public.normalize_br_cnpj('') = '';
  begin perform public.normalize_br_cnpj(null); raise exception 'NULL deveria falhar';
  exception when sqlstate '22004' then null; end;
  begin perform public.normalize_br_cnpj('12ABC34501D@35'); raise exception 'caractere deveria falhar';
  exception when sqlstate '22023' then null; end;
  begin perform public.normalize_br_cnpj('12ABC34501DE3'); raise exception 'tamanho deveria falhar';
  exception when sqlstate '22023' then null; end;

  assert public.is_valid_br_cnpj('12.ABC.345/01DE-35');
  assert public.is_valid_br_cnpj('48.013.461/0001-25');
  assert not public.is_valid_br_cnpj('12ABC34501DE45'); -- primeiro DV invalido
  assert not public.is_valid_br_cnpj('12ABC34501DE34'); -- segundo DV invalido
  assert not public.is_valid_br_cnpj('12ABC34501DE3');
  assert not public.is_valid_br_cnpj('12ABC34501D@35');
  assert not public.is_valid_br_cnpj('00000000000000');
  assert not public.is_valid_br_cnpj(null);
  assert not public.is_valid_br_cnpj('');
  assert public.format_br_cnpj(null) is null;
  assert public.format_br_cnpj('') = '';
  assert public.format_br_cnpj('12abc34501de35') = '12.ABC.345/01DE-35';
  assert public.format_br_cnpj('48013461000125') = '48.013.461/0001-25';
end;
$$;

create temporary table cnpj_trigger_contract (
  id bigint generated always as identity primary key, cnpj text not null default ''
) on commit drop;
create function pg_temp.normalize_test_client_cnpj() returns trigger language plpgsql as $$
begin new.cnpj := public.format_br_cnpj(new.cnpj); return new; end;
$$;
create trigger normalize_test_client_cnpj_trigger before insert or update on cnpj_trigger_contract
for each row execute function pg_temp.normalize_test_client_cnpj();

insert into cnpj_trigger_contract default values;
insert into cnpj_trigger_contract(cnpj) values ('12ABC34501DE35'), ('48.013.461/0001-25');
update cnpj_trigger_contract set cnpj = '' where id = 1;
update cnpj_trigger_contract set cnpj = '12.abc.345/01de-35' where id = 2;
do $$ begin
  assert (select cnpj from cnpj_trigger_contract where id = 1) = '';
  assert (select cnpj from cnpj_trigger_contract where id = 2) = '12.ABC.345/01DE-35';
  assert (select cnpj from cnpj_trigger_contract where id = 3) = '48.013.461/0001-25';
end; $$;

-- Teste fiel do DDL em pg_temp. As definicoes abaixo sao copias literais das
-- migrations, alterando somente public.* para pg_temp.rollback_*.
create function pg_temp.rollback_format(input_value text) returns text language plpgsql immutable as $$
declare digits text; begin digits := regexp_replace(coalesce(input_value, ''), '\D', '', 'g');
if length(digits)=14 then return regexp_replace(digits, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5'); end if;
return coalesce(input_value, ''); end; $$;

create temporary table rollback_definition_contract(definition text not null) on commit drop;
insert into rollback_definition_contract
select pg_get_functiondef('pg_temp.rollback_format(text)'::regprocedure);

create function pg_temp.rollback_normalize(input_value text) returns text language plpgsql immutable as $$
declare normalized text;
begin
  if input_value is null then raise exception using errcode='22004', message='CNPJ nao pode ser nulo para normalizacao.'; end if;
  if btrim(input_value)='' then return ''; end if;
  normalized := upper(trim(input_value));
  normalized := regexp_replace(normalized, '[./[:space:]-]', '', 'g');
  if normalized !~ '^[A-Z0-9]{12}[0-9]{2}$' then
    raise exception using errcode='22023', message='CNPJ deve conter 12 caracteres alfanumericos e 2 digitos verificadores numericos.';
  end if;
  return normalized;
end; $$;

create function pg_temp.rollback_validate(input_value text) returns boolean language plpgsql immutable as $$
declare normalized text; first_sum integer:=0; second_sum integer:=0; first_digit integer; second_digit integer;
first_weights integer[]:=array[5,4,3,2,9,8,7,6,5,4,3,2]; second_weights integer[]:=array[6,5,4,3,2,9,8,7,6,5,4,3,2]; position integer;
begin
  if input_value is null or btrim(input_value)='' then return false; end if;
  begin normalized:=pg_temp.rollback_normalize(input_value); exception when sqlstate '22023' then return false; end;
  if normalized ~ '^([0-9])\1{13}$' then return false; end if;
  for position in 1..12 loop first_sum:=first_sum+(ascii(substr(normalized,position,1))-48)*first_weights[position]; end loop;
  first_digit:=case when first_sum%11<2 then 0 else 11-first_sum%11 end;
  for position in 1..12 loop second_sum:=second_sum+(ascii(substr(normalized,position,1))-48)*second_weights[position]; end loop;
  second_sum:=second_sum+first_digit*second_weights[13]; second_digit:=case when second_sum%11<2 then 0 else 11-second_sum%11 end;
  return substr(normalized,13,2)=first_digit::text||second_digit::text;
end; $$;

create or replace function pg_temp.rollback_format(input_value text) returns text language plpgsql immutable strict as $$
declare normalized text;
begin
  if input_value is null then return null; end if;
  if btrim(input_value)='' then return ''; end if;
  normalized:=pg_temp.rollback_normalize(input_value);
  return substr(normalized,1,2)||'.'||substr(normalized,3,3)||'.'||substr(normalized,6,3)||'/'||substr(normalized,9,4)||'-'||substr(normalized,13,2);
end; $$;

do $$ begin
  assert pg_temp.rollback_normalize('12.abc.345/01de-35')='12ABC34501DE35';
  assert pg_temp.rollback_validate('12.ABC.345/01DE-35');
  assert not pg_temp.rollback_validate('12.ABC.345/01DE-34');
  assert pg_temp.rollback_format('12ABC34501DE35')='12.ABC.345/01DE-35';
end; $$;

-- Ordem e DDL reais do rollback, isolados no schema temporario.
create or replace function pg_temp.rollback_format(input_value text) returns text language plpgsql immutable as $$
declare digits text; begin digits := regexp_replace(coalesce(input_value, ''), '\D', '', 'g');
if length(digits)=14 then return regexp_replace(digits, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5'); end if;
return coalesce(input_value, ''); end; $$;
drop function pg_temp.rollback_validate(text) restrict;
drop function pg_temp.rollback_normalize(text) restrict;

do $$ begin
  assert pg_temp.rollback_format('48.013.461/0001-25') = '48.013.461/0001-25';
  assert pg_temp.rollback_format('12ABC34501DE35') = '12ABC34501DE35';
  assert pg_get_functiondef('pg_temp.rollback_format(text)'::regprocedure) = (select definition from rollback_definition_contract);
  assert to_regprocedure('pg_temp.rollback_validate(text)') is null;
  assert to_regprocedure('pg_temp.rollback_normalize(text)') is null;
end; $$;

rollback;
