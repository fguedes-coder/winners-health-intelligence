-- Desempenho: regra dos lançamentos duplicados do TXT (07/12/2026)
--
-- A view eventos_duplicados_marcados juntava cada lançamento aos grupos de
-- possíveis duplicados com 11 comparações IS NOT DISTINCT FROM. Esse tipo de
-- comparação não usa hash: com 8.187 lançamentos virava 8,6 milhões de testes
-- (1,3 s por consulta). eventos_utilizacao_dedup depende dela, e as páginas
-- Dashboard, Sinistralidade, Utilização, Radar e Relatórios leem os eventos de
-- mil em mil (9 consultas seguidas), o que dava ~7 s a cada clique.
--
-- A regra é a mesma; só a junção passou a ser por uma chave (o texto da linha
-- com as 11 colunas, que trata NULL como igual a NULL, como antes). Conferido
-- em produção antes de aplicar: as mesmas 1.047 linhas, 1,3 s → 0,035 s.
-- Aplicado em produção em 07/12/2026.

CREATE OR REPLACE VIEW public.eventos_duplicados_marcados WITH (security_invoker = on) AS
 WITH grupo_stats AS (
         SELECT ROW(eventos_utilizacao.cod_usuario, eventos_utilizacao.prestador_nome, eventos_utilizacao.prestador_cnpj, eventos_utilizacao.data_atendimento, eventos_utilizacao.data_pagamento, eventos_utilizacao.valor_pago, eventos_utilizacao.valor_apresentado, eventos_utilizacao.servico, eventos_utilizacao.servico_principal, eventos_utilizacao.categoria_atendimento, eventos_utilizacao.grupo_estatistico)::text AS chave,
            count(*) AS grupo_tamanho,
            count(DISTINCT eventos_utilizacao.importacao_id) AS qtd_importacoes_no_grupo
           FROM eventos_utilizacao
          GROUP BY 1
         HAVING count(*) > 1
        ), ranked AS (
         SELECT e.id,
            e.importacao_id,
            e.apolice_id,
            e.subestipulante_id,
            e.cod_usuario,
            e.tipo_beneficiario,
            e.sexo,
            e.idade,
            e.plano,
            e.prestador_codigo,
            e.prestador_nome,
            e.prestador_cnpj,
            e.grupo_estatistico,
            e.servico_principal,
            e.servico,
            e.categoria_atendimento,
            e.posicao_prestador,
            e.valor_apresentado,
            e.valor_pago,
            e.valor_copart,
            e.valor_empresa,
            e.data_atendimento,
            e.data_pagamento,
            e.data_internacao,
            e.internacao,
            e.saude_mental,
            e.competencia,
            e.created_at,
            gs.grupo_tamanho,
            gs.qtd_importacoes_no_grupo,
            row_number() OVER (PARTITION BY e.cod_usuario, e.prestador_nome, e.prestador_cnpj, e.data_atendimento, e.data_pagamento, e.valor_pago, e.valor_apresentado, e.servico, e.servico_principal, e.categoria_atendimento, e.grupo_estatistico ORDER BY e.created_at, e.id) AS rn
           FROM eventos_utilizacao e
             JOIN grupo_stats gs ON gs.chave = ROW(e.cod_usuario, e.prestador_nome, e.prestador_cnpj, e.data_atendimento, e.data_pagamento, e.valor_pago, e.valor_apresentado, e.servico, e.servico_principal, e.categoria_atendimento, e.grupo_estatistico)::text
        )
 SELECT r.id,
    r.importacao_id,
    i.arquivo_nome AS arquivo_origem,
    i.competencia AS competencia_importacao,
    r.competencia AS competencia_evento,
    r.apolice_id,
    r.subestipulante_id,
    r.plano,
    r.data_pagamento,
    r.cod_usuario AS beneficiario_carteirinha,
    bn.nome AS beneficiario_nome,
    r.prestador_nome,
    r.data_atendimento,
    r.valor_pago,
    r.servico,
    r.rn AS ocorrencia_numero,
    r.grupo_tamanho,
        CASE
            WHEN r.qtd_importacoes_no_grupo > 1 THEN 'duplicata_entre_arquivos'::text
            ELSE 'duplicata_dentro_do_mesmo_arquivo'::text
        END AS tipo_duplicidade,
    r.created_at
   FROM ranked r
     JOIN importacoes i ON i.id = r.importacao_id
     LEFT JOIN beneficiario_nomes bn ON bn.carteirinha = r.cod_usuario
  WHERE i.arquivo_nome = '81938.txt'::text AND (r.competencia = ANY (ARRAY['2026-01'::text, '2026-02'::text, '2026-03'::text])) OR (r.id = ANY (ARRAY['c43ebecf-0ac2-46a7-acbd-837fbfa05948'::uuid, '3eae6293-53b3-4bcd-9f98-f13f98b276b8'::uuid, 'd1eb9451-fabd-4d95-9bea-1b7fe72adeb3'::uuid, '7dbb8ac0-72a7-463f-aff4-833df2eb7cb6'::uuid, '0c3e5842-466c-4784-8fe6-81620998fbd1'::uuid]));
