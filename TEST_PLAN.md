# Backend Test Plan - Advogado 2.0

## Spec 012

- Cobrir ocultacao de localidades inativas nas listagens admin.
- Cobrir reativacao pelo `POST` preservando o ID e conflito para duplicata ativa.
- Roles, catalogo, duplicidade, exclusao vinculada e cidade/estado incorretos.
- Disponibilidade, legado sem cidade, deduplicacao, paginacao 5 e allowlist.
- Regressao de `/v1/match`; `EXPLAIN` real pendente ate migration controlada.

## Harness Obrigatorio

Comando principal:

- `npm run harness`

O harness executa:

- `npm run typecheck`
- `npm run test`
- `npm run build`
- `npm run migration:check`
- `npm run smoke`

## Performance Das Listas Admin

- `npm run admin-filter:perf`: executa 2 aquecimentos e 7 amostras por rota
  autenticada, sem imprimir token, PII ou corpos de resposta.
- `ADMIN_FILTER_PERF_BASE_URL=https://... npm run admin-filter:perf`: repete o
  mesmo benchmark pela URL publica; destinos HTTP sao recusados.
- Orcamento padrao: p95 menor ou igual a `1500 ms`, configuravel por
  `ADMIN_FILTER_P95_BUDGET_MS`.
- `scripts/sql/admin-filter-explain.sql`: diagnostico read-only para confirmar
  indices e revisar `Planning Time`, `Execution Time` e buffers no SQL Editor.
- Em tabelas pequenas, `Seq Scan` pode ser a escolha correta do PostgreSQL e
  nao deve ser tratado isoladamente como falha.

Resultado em 2026-06-12 apos aplicacao da migration `0013`: benchmark com
Supabase real passou. P95: advogados/status `267.7 ms`, advogados/busca
`240.7 ms`, oracoes/status `235.4 ms`, usuarios/busca `165.5 ms` e parceiros
`113.8 ms`. Todas as respostas foram `200`, paginadas e com persistencia
Supabase. O `EXPLAIN` direto ficou pendente porque `psql` nao esta instalado
neste ambiente; a tentativa pelo PostgREST retornou `PGRST107`, pois planos
estao desabilitados no projeto. O SQL read-only esta pronto para execucao no
Supabase SQL Editor.

Depois da publicacao, a hidratacao de perfis e especialidades foi paralelizada
sem alterar contrato. Benchmark Railway com 7 amostras: busca de advogados caiu
de `1443.8 ms` para `1281.6 ms` p95; status ficou em `1463 ms` p95 com mediana
de `1052.6 ms`, ainda abaixo do budget. `npm run prod:smoke` passou integralmente
e limpou 2 eventos de match e 3 pedidos neutros.

## Testes Minimos

- Auth/roles.
- Geocoding parser.
- Match por coordenadas.
- CEP invalido.
- Advogado sem coordenada.
- Urgencia idempotente.
- Eventos de WhatsApp.
- Admin status update.
- Retencao LGPD de `match_events`.
- Retencao LGPD de `prayer_requests`.

## Smoke API

- `GET /health`.
- `GET /v1/areas`.
- `POST /v1/match`.
- `GET /v1/admin/lawyers` sem token retorna `401`.
- `GET /v1/admin/lawyers` com role errada retorna `403`.

- `POST /v1/admin/geocode/cep` com CEP valido deve retornar endereco normalizado; quando o provider achar coordenada de confianca media/alta, o cadastro/aprovacao pode persistir coordenada.
- CEP com endereco completo sem resultado no Nominatim deve tentar bairro/cidade antes de cair para cidade/UF ampla.

## Spec 007 - Retencao LGPD

- `npm run test -- --run tests/matchEventsRetention.test.ts`: valida cutoff de 90 dias, dry-run sem delete, bloqueio de apply sem confirmacao, apply confirmado via mock e janela invalida.
- `npm run retention:match-events`: dry-run real; conta eventos antigos sem alterar dados e sem imprimir coordenada exata.
- Apply destrutivo exige `npm run retention:match-events -- --apply` com `MATCH_EVENTS_RETENTION_CONFIRMATION=APPLY_MATCH_EVENTS_RETENTION`.

Resultado em 2026-06-02: testes focados exit code 0; dry-run exit code 0 com `matchedEvents=0`, `deletedEvents=0`, `applied=false`; harness backend exit code 0 com 36 testes.

## Spec 008 Parte 3 - Retencao LGPD De Oracao

- `npm run test -- --run tests/prayerRequestsRetention.test.ts`: valida cutoff de 90 dias, dry-run sem delete, bloqueio de apply sem confirmacao, apply confirmado via mock e janela invalida.
- `npm run retention:prayer-requests`: dry-run real; conta pedidos antigos sem alterar dados e sem imprimir texto de oracao.
- Apply destrutivo exige `npm run retention:prayer-requests -- --apply` com `PRAYER_REQUESTS_RETENTION_CONFIRMATION=APPLY_PRAYER_REQUESTS_RETENTION`.
- `npm run prod:smoke` deve validar `POST /v1/prayer-requests` sem eco de texto e limpar os pedidos neutros criados no proprio smoke.

Resultado em 2026-06-03: testes focados exit code 0; dry-run exit code 0 com `matchedRequests=0`, `deletedRequests=0`, `applied=false`; harness backend exit code 0 com 50 testes; `prod:smoke` Railway exit code 0 com `prayerRequestsDeleted=2`.

## Evidencias

- 2026-06-05 hotfix GEO/admin CEP: `npm run test -- --run tests/geocoding.test.ts tests/app.test.ts` exit 0 (59 testes), `npm run typecheck` exit 0, sonda real segura do CEP informado retornou `hasCoordinate=true`, `precision=cep_centroid`, `confidence=medium`, `npm run harness` exit 0 (70 testes, build, migration dry-run e smoke local) e `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke` exit 0 apos deploy Railway do commit `b0b4ea6`.

Registrar comando, cwd, exit code, resultado e lacunas.


## SPEC-020 - Dominio admin (2026-11-14)

CORS inclui https://admin.advogado20.com.br e mantem origin Vercel durante transicao, inclusive com override legado. Preflight authorization validado e origin malicioso rejeitado. Sem migrations. Harness local OK; publicacao e smoke remoto em andamento.


## SPEC-021 - Gestao administrativa / 2026-11-14

GET /v1/admin/cities aceita includeInactive=true apenas para admin; padrao preserva ativos e catalogo publico permanece filtrado. Reativacao via PATCH /v1/admin/cities/:id com active=true preserva identidade e coordenadas. POST antigo mantem compatibilidade; admin novo solicita escolha antes de PATCH. Harness112 testes/tipos/build/17 migrations estaticas/smoke OK. Sem migration ou exclusao de dados. Consulta real confirmou Sao Paulo/SP como cidade ativa preexistente.


## SPEC-022 - Dashboard e consulta por estado / 2026-11-14

GET /v1/admin/dashboard exige role admin e retorna somente agregados com Cache-Control private/no-store. Snapshot minimal de profiles/lawyer_profiles/cities/states percorre todas as paginas porID, count exact e tamanho efetivo devolvido. Service separa usuarios do app (client+lawyer, sem admin), clientes, contaslawyer, novos30dias, cadastros porstatus, elegiveis e cidades/regioes/UF. Regiao usa cidade de atendimento, nao OAB/localizacao de cliente; Nao informado incluido no denominador. Erro parcial retorna502, nao zero. Sem migration. Harness131 testes/tipos/build/smoke OK; publicar antesadmin.


## SPEC-023 - Operacao no dashboard / 2026-11-14

CON-022 recebe operations.prayers(total,pending,read,readPercentage), partners e benefits(total,active,inactive,activePercentage). Snapshot repo conta apenas HEAD/count exact porstatus e active; nao carrega texto/autor/midia/descricao. Sem limite de primeira pagina e sem migration. Status de oracao continuam received/read, como confirmado pelo usuario; lida nao e respondida. Qualquer erro no contador aborta snapshot502. Memoria tem mesmo contrato. Harness137 testes/tipos/build/smoke OK.

## SPEC-024
Harness + testes de prova/replay/roles/compensacao, deeplink/refresh/logout e smoke webmock. Prova Supabase real com cleanup no back/scripts/auth024-provider-smoke.ts, executada somente para conta descartavel autorizada. Roteiroreal de email, Google, Android cold/warm e APK e bloqueante; consultar AUTH_LINKS.md.

SPEC-024 TASK-245: CI quality.yml executa npmci/Harness/audit-high em Node22/Linux, com preservacao de evidencias. Excecao TDD para configuracao: prova substituta e execucao real do workflow GitHub; nao substitui Resend/Android.

## Banner Auth aprovado — TASK248

- tests/authEmailBanner.test.ts verifica hash exato da arte aprovada, dimensões PNG, peso, anexo único, CID correspondente, alt e fallback textual/CTA fora da imagem.
- tests/passwordRecovery.test.ts verifica payload e chave idênticos no retry; testes de segurança de convite preservados.
- Harness Node22 e smoke do dist com provedor interceptado; capturas Chromium600/360 e imagens bloqueadas em harness-results/email-banner/ na raiz geral. Sem envio real. Conferir Gmail/Outlook após publicação autorizada.

## SPEC-026 - provas locais

accountDeletion.test.ts e accountDeletionRoutes.test.ts cobrem falhas/retry, leases, dados associados, permissao, flag e confirmacao. PostgreSQL local/SDK transport simulado, HTTP e browser com API interceptada em harness-results/spec026-recoverable-deletion na raiz. Executar ainda staging real/Auth/Storage/CDN e concorrencia com conexoes independentes antes da ativacao.
