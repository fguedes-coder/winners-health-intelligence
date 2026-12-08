-- Envio do Relatório Executivo por e-mail (08/12/2026)
--
-- O e-mail sai pela caixa da Winners (mailcow, mail.winnerscorretora.com.br,
-- o mesmo servidor que o Outlook usa) e uma cópia é gravada em "Enviados"
-- por IMAP — aparece no Outlook como se tivesse sido mandado de lá.
--
-- * Remetente e destinatários padrão: colunas novas em relatorio_config.
-- * Senha da caixa: CRIPTOGRAFADA no Supabase Vault (secret
--   'email_relatorio_senha'), cadastrada em Configurações → E-mail de envio.
--   Mesmo modelo da chave do Claude (supabase/assistente.sql): a rota de envio
--   lê pela função senha_email_relatorio(), executável por usuário
--   autenticado — aceito porque só a equipe da Winners entra no sistema. Use
--   uma SENHA DE APLICATIVO do mailcow (só SMTP e IMAP), não a senha da caixa.
-- * relatorio_envios: registro de cada disparo (sem o corpo do e-mail).

alter table public.relatorio_config
  add column if not exists email_remetente text,
  add column if not exists email_remetente_nome text,
  add column if not exists email_para text[] not null default '{}',
  add column if not exists email_cc text[] not null default '{}';

-- ---- Senha no cofre ----
create or replace function public.salvar_senha_email_relatorio(p_valor text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v text := coalesce(p_valor, '');
begin
  if length(v) < 6 then
    raise exception 'senha inválida';
  end if;
  select id into v_id from vault.secrets where name = 'email_relatorio_senha';
  if v_id is null then
    perform vault.create_secret(v, 'email_relatorio_senha', 'Envio do relatório por e-mail — senha da caixa do remetente');
  else
    perform vault.update_secret(v_id, v);
  end if;
end;
$$;
revoke all on function public.salvar_senha_email_relatorio(text) from public, anon;
grant execute on function public.salvar_senha_email_relatorio(text) to authenticated;

-- Para a tela: só se está cadastrada e quando (nada da senha).
create or replace function public.status_senha_email_relatorio()
returns table (atualizado_em timestamptz)
language sql
security definer
set search_path = ''
as $$
  select s.updated_at from vault.secrets s where s.name = 'email_relatorio_senha';
$$;
revoke all on function public.status_senha_email_relatorio() from public, anon;
grant execute on function public.status_senha_email_relatorio() to authenticated;

-- Para a rota de envio (servidor).
create or replace function public.senha_email_relatorio()
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'email_relatorio_senha';
$$;
revoke all on function public.senha_email_relatorio() from public, anon;
grant execute on function public.senha_email_relatorio() to authenticated;

-- ---- Registro dos envios ----
create table if not exists public.relatorio_envios (
  id bigint generated always as identity primary key,
  enviado_em timestamptz not null default now(),
  enviado_por uuid,
  competencias text[] not null,
  remetente text not null,
  para text[] not null,
  cc text[] not null default '{}',
  assunto text not null,
  anexo text not null,
  message_id text,
  copia_enviados boolean not null default false
);

alter table public.relatorio_envios enable row level security;

-- Padrão do projeto: 4 policies para authenticated.
create policy relatorio_envios_select on public.relatorio_envios for select to authenticated using (true);
create policy relatorio_envios_insert on public.relatorio_envios for insert to authenticated with check (true);
create policy relatorio_envios_update on public.relatorio_envios for update to authenticated using (true) with check (true);
create policy relatorio_envios_delete on public.relatorio_envios for delete to authenticated using (true);

grant select, insert, update, delete on public.relatorio_envios to authenticated;
