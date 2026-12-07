-- Vidas e valor da fatura por subestipulante (07/12/2026)
--
-- Fonte: Portal do Corretor → Consultar Faturamento → Saúde, uma linha por
-- código de empresa (82CC9 matriz; 82CCA, 82CCB, 82CCC filiais). Com isso o
-- relatório mostra o custo por vida ativa de cada filial, não só o custo por
-- quem usou. A soma bate com faturas (nov/26: 132 vidas, R$ 88.883,96).
create table if not exists public.faturas_subestipulante (
  competencia text not null,
  codigo text not null,
  vidas integer,
  valor numeric(14, 2),
  atualizado_em timestamptz not null default now(),
  primary key (competencia, codigo)
);

alter table public.faturas_subestipulante enable row level security;

-- Padrão do projeto: 4 policies para authenticated.
create policy faturas_sub_select on public.faturas_subestipulante for select to authenticated using (true);
create policy faturas_sub_insert on public.faturas_subestipulante for insert to authenticated with check (true);
create policy faturas_sub_update on public.faturas_subestipulante for update to authenticated using (true) with check (true);
create policy faturas_sub_delete on public.faturas_subestipulante for delete to authenticated using (true);

grant select, insert, update, delete on public.faturas_subestipulante to authenticated;

-- O robô (chave de serviço) grava a leitura da Consultar Faturamento.
grant select, insert, update on public.faturas_subestipulante to service_role;
