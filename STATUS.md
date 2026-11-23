# Atualizacao 2026-11-14 - Privacidade no App Platform

## SPEC-027 — candidato integrado validado — 2026-11-16

Candidato isolado em `.codex/worktrees/rc-20261116/{back,admin,mobile}`, branches locais release/rc-20261116. Integra SPEC-025, SPEC-026 e banner aprovado nas partes aplicáveis; preserva Auth/fonte mobile vc9 e todos os checkouts anteriores. Harness backend200/admin46/mobile40 passou, com tipos/builds locais aplicáveis/smokes. Staging Supabase real:15 verificações API/Auth/Storage/admin +4 mídia/concorrência; filtro de Usuários e paginação comprovados. UI real confirmou exclusão; cleanup final Auth0/perfis0/objetos0/pedidos pendentes0;169 arquivos de fonte conferidos. Evidências `harness-results/rc-20261116/REPORT.md` e CLI_AUDIT.md.

Integração/staging demonstrados; estado global de release QUESTIONAR pelos gates Android/AAB/Play, URL canônica, produção/schema/segurança/retenção/histórico. Sem publicação em produção, push, envio de email ou build pago/EAS. Admin dist é de teste em loopback. Os registros anteriores abaixo são históricos e não descrevem o candidato consolidado atual.

API minimiza novos match_events: sem coordenada, precisao ou distancia. Aplicar migration 0017 antes deste deploy. CHECK NOT VALID preserva linhas historicas; saneamento legado e agendamento sao gates separados. Validar login, match, perfil e prayer-requests apos deploy.

# Backend Status - Advogado 2.0

- 2026-07-25 Google OAuth cadastro explicito OK: `POST /v1/auth/oauth-client/complete`
  agora diferencia login e cadastro pelo body `{ "createProfile": boolean }`.
  Login Google sem `public.profiles` continua retornando `404 PROFILE_NOT_FOUND`
  sem criar cadastro automatico. Cadastro Google explicito com
  `createProfile: true` cria `profiles.role=client` usando a identidade OAuth
  validada pelo Supabase. Perfil existente, inclusive advogado, segue retornando
  sem conversao de role. Contratos atualizados em `API_CONTRACTS.md` e
  `openapi.yaml`. Gates: teste focado Google OAuth passou, `npm run harness`
  exit 0 com 100 testes/build/migration dry-run/smoke e
  `npm audit --omit=dev --audit-level=high` exit 0. Ressalva: alertas de
  tooling dev exigiriam `npm audit fix --force` e nao foram aplicados.

- 2026-07-24 Google OAuth cliente local OK: nova rota
  `POST /v1/auth/oauth-client/complete` valida o Bearer token Supabase Auth,
  retorna profile existente sem converter role e bloqueia usuario com
  `blockedAt`. Ajuste de 2026-07-24 removeu o cadastro automatico via Google:
  usuario OAuth sem `public.profiles` agora recebe `404 PROFILE_NOT_FOUND` e
  nenhum profile `client` e criado. Contratos atualizados em `API_CONTRACTS.md`
  e `openapi.yaml`. Gates: `npm run test` passou com 99 testes, `npm run
  typecheck` passou e `npm run harness` exit 0 incluindo build, migration
  dry-run e smoke. Lacuna: smoke real em producao depende de executar login
  Google pelo app/mobile apos publicacao/build.

- 2026-07-12 Spec 016: cobertura Vitest e CI configuradas. `npm run test:coverage`,
  typecheck, build e audit de dependencias de producao passaram; 96 testes, baseline
  55,13% linhas/statements, 58,06% funcoes e 73,77% branches. Meta de 100% permanece
  aberta para auth/privacidade, rotas admin, Supabase repositories e ramos negativos.
  Logs Pino/Fastify em producao mantem redacao de PII/secrets; sem deploy remoto.

- 2026-07-03: migration `0015_lawyer_events.sql` aplicada manualmente pelo usuario
  no Supabase SQL Editor e validada em producao. Sonda autenticada registrou
  `profile_view` e `whatsapp_click` com `201 recorded=true`, validou dedupe com
  `200 duplicate=true` e dashboard do advogado agregou `profileViews=1`,
  `whatsappClicks=1`, `contacts=1`, `conversionRate=1`; eventos de verificacao
  foram limpos por `dedupe_key`. `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke`
  OK apos a aplicacao.
- 2026-07-03: hotfix pos-deploy dos insights publicado localmente. Smoke real
  confirmou backend Railway com rota nova no ar, mas dashboard do advogado retornou
  `500` enquanto a migration `0015_lawyer_events.sql` nao existe no Supabase
  remoto. `SupabaseLawyerEventRepository` agora degrada erros especificos de
  migration ausente para metricas zeradas/evento nao registrado, evitando quebra
  do painel ate a aplicacao manual no SQL Editor. Gates locais: `npm run typecheck`,
  teste focado de dashboard e `npm run harness` OK. Pos-push: `npm run prod:smoke`
  OK em producao, dashboard advogado voltou a `200`; sonda autenticada de
  `POST /v1/lawyers/:id/events` retornou `200` com `recorded=false` enquanto a
  migration aguarda. Lacuna: aplicar `0015` no Supabase remoto; tentativa local
  bloqueada porque `SUPABASE_DB_URL` atual nao e URL Postgres e `psql` nao esta
  disponivel.
- 2026-07-03: insights do advogado implementados localmente. Nova rota
  `POST /v1/lawyers/:id/events` registra `profile_view` e `whatsapp_click` com
  payload minimo, auth e dedupe opcional; dashboard do advogado agrega metricas
  reais por `lawyer_event_counts` sem trazer eventos brutos. Migration
  `0015_lawyer_events.sql` cria tabela, indices e RPC. Gates: teste focado falhou
  antes e passou depois; `npm run typecheck`, `npm run test` (96), `npm run smoke`,
  `npm run migration:check`, `npm run build` e `npm run harness` OK. Lacuna:
  migration ainda nao aplicada no Supabase remoto.
- 2026-06-25: catalogo publico de estados/cidades passou a ser independente da
  area juridica selecionada. `GET /v1/states` e
  `GET /v1/states/:stateId/cities` continuam retornando somente localidades ativas
  com ao menos um advogado elegivel, mas agora ignoram `areaIds` em query por
  compatibilidade com clientes antigos. O filtro por area permanece nos matches.
  Gate: TDD focado falhou antes e passou depois; typecheck, teste focado, smoke e
  harness backend OK.
- 2026-06-19: fixtures/memoria do advogado RJ de teste renomeados para remover nome
  proprio solicitado, sem alterar contrato, schema, rotas ou dados de producao.
  Arquivos: `src/db/seeds/001_match_fixtures.sql` e
  `src/repositories/memoryRepositories.ts`. Gate: `npm run harness` exit `0`
  (typecheck, 95 testes, build, migration dry-run e smoke local).
- 2026-06-12: hidratacao das listas de advogados paralelizada no commit
  `01ee531`, sem mudanca de contrato. Benchmark Railway com 7 amostras reduziu
  busca de `1443.8 ms` para `1281.6 ms` p95; todas as rotas permaneceram abaixo
  de `1500 ms`. Smoke de producao passou com limpeza completa. `EXPLAIN` via
  PostgREST esta desabilitado (`PGRST107`); SQL read-only segue disponivel para
  o SQL Editor.
- 2026-06-12: performance das listas admin validada apos aplicacao da migration
  `0013`. `npm run admin-filter:perf` passou com p95 entre `113.8 ms` e
  `267.7 ms`, abaixo do budget de `1500 ms`, usando Supabase real e sem escrita,
  PII ou token no relatorio. Diagnostico `EXPLAIN` read-only versionado para
  execucao no SQL Editor; `psql` segue indisponivel localmente. Gates completos:
  backend 92 testes, admin 25, mobile 16, builds/harness/audits e Expo check OK.
- 2026-06-10: catalogo publico de localidades ajustado para retornar somente
  estados/cidades com advogado elegivel para busca por cidade, com filtro opcional
  por `areaIds` e tolerancia a slug/UUID no Supabase. `npm run harness` exit `0`
  com `84` testes; sonda local Supabase para `areaIds=civil` retornou apenas
  localidades elegiveis.

## Spec 012 - 2026-06-10

- Refinamento do catalogo: `GET /v1/admin/states` e `/v1/admin/cities` retornam
  somente ativos. `POST` com chave inativa reativa o registro existente; chave ativa
  duplicada permanece `409`. Teste de regressao incluido; Harness com 83 testes OK.
- Ajuste de exclusao em 2026-06-10: `DELETE /v1/admin/states/:id` agora bloqueia
  com `409` seguro quando ha cidade ativa ou vinculo, mas permite apagar o estado
  quando restam apenas cidades inativas nao vinculadas, removendo essas cidades antes.
  Gates backend: `tests/app.test.ts`, typecheck e harness OK.

Migration `0011` criou o catalogo; migration `0012` simplifica a busca por cidade,
semeia DF/regioes administrativas e remove a metrica de distancia do contrato publico.
Catalogo, vinculo/disponibilidade e `POST /v1/match/by-city` implementados. Smoke
autenticado/remoto permanece pendente.

**Ultima atualizacao:** 2026-06-10
**Fase:** BACKEND / ADMIN OPERACIONAL PRODUCAO / SPEC010 PUBLICADA
**Veredito:** SPEC011_ME_NAME_LOCAL_OK / BACKEND_GEO_BAIRRO_CEP_LOCAL_OK / GEO_MATCH_CENTROIDE_BAIXA_CONFIANCA_PUBLICADO_OK / SPEC010_BACKEND_PUBLICADO_OK / PERFIL_ADVOGADO_SOCIAIS_PRODUCAO_OK / MIGRATION_0006_APLICADA_OK / MIGRATION_0005_APLICADA_OK / ADMIN_OPERACIONAL_ORACOES_USUARIOS_MIDIA_PRODUCAO_OK / MIGRATION_0004_APLICADA_OK / CLIENT_SIGNUP_PRODUCAO_OK / CLIENT_SIGNUP_BACKEND_LOCAL_OK / MATCH_EVENTO_NAO_BLOQUEIA_RESPOSTA_LOCAL_OK / SPEC008_PARTE3_RETENCAO_ORACAO_PUBLICADA_OK

- [x] Nomes do catalogo juridico normalizados em portugues em 2026-06-10: `Direito de Família`, `Direito Previdenciário` e `Direito Tributário`. A migration pendente `0010` agora atualiza idempotentemente os nomes das 8 areas existentes, alem de adicionar as duas novas.
- [x] Catalogo juridico ampliado localmente em 2026-06-10 para 8 areas com `Direito Empresarial` e `Direito Tributario`. O modo memory, a foundation e a migration aditiva idempotente `0010_add_empresarial_tributario_specialties.sql` foram atualizados; `/v1/areas` e testes garantem as 8 opcoes usadas por mobile/admin. Gates: `npm run typecheck`, `tests/app.test.ts` 54 testes, `npm run migration:check` e `npm run harness` 79 testes exit 0. Migration `0010` ainda nao aplicada remotamente.
- [x] Spec 011 backend local OK em 2026-06-10: `GET /v1/me` e `POST /v1/auth/change-password` passam a retornar `user.name` a partir de `profiles.name`, sem migration e sem alterar auth/roles. O campo e aditivo para permitir saudacao nominal no mobile. Gates: `npm run test -- --run tests/app.test.ts` exit 0 (54 testes), `npm run typecheck` exit 0, `npm run harness` exit 0 (79 testes, build, migration dry-run e smoke local).
- [x] Revalidacao Spec 011 backend em 2026-06-10: `npm run typecheck`, `npm run test -- --run tests/app.test.ts`, `npm run harness` e `git diff --check` passaram; nenhum schema/migration novo foi criado para o campo aditivo `name`.
- [x] Hotfix GEO/admin CEP publicado em 2026-06-05 no commit `b0b4ea6`: CEP de Samambaia com bairro retornado como `Samambaia Sul (Samambaia)` agora e normalizado antes da consulta Nominatim, o provider tenta endereco completo, bairro/cidade e cidade/UF, consulta ate 5 resultados e escolhe a melhor confianca antes de devolver fallback amplo. Sonda real segura local e Railway do CEP informado pelo usuario retornou `hasCoordinate=true`, `precision=cep_centroid`, `confidence=medium`, sem imprimir coordenada exata. Gates: `npm run test -- --run tests/geocoding.test.ts tests/app.test.ts` exit 0 (59 testes), `npm run typecheck` exit 0, `npm run harness` exit 0 (70 testes, build, migration dry-run e smoke local) e `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke` exit 0 com limpeza de 2 eventos e 3 pedidos neutros.
- [x] Primeiro acesso do advogado publicado em 2026-06-05 no commit `34f7fd2`: `POST /v1/admin/lawyers` provisiona convite Supabase Auth por e-mail antes de criar `profiles.role=lawyer` com `id=auth.users.id`; `POST /v1/admin/lawyers/:id/access-invite` ativa legados; `POST /v1/auth/change-password` atualiza senha autenticada e limpa `mustChangePassword`; `GET /v1/me` retorna estado seguro de primeiro acesso. Migration `0007_lawyer_access_invites.sql` aplicada no Supabase com campos operacionais e RPC de revinculo legado nao destrutivo. Gates: `npm run harness` exit 0 (69 testes, build, migration dry-run e smoke), smoke publico confirmou rota nova `401` e `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke` exit 0.
- [x] Hotfix convite advogado publicado em 2026-06-05 no commit `dfaad5b`: `inviteUserByEmail` agora envia `redirectTo` configuravel por `LAWYER_INVITE_REDIRECT_URL` (padrao `https://advogado20admin.vercel.app/primeiro-acesso`) para nao cair no Site URL `localhost:3000` do Supabase. Gates: `npm run harness` exit 0 e `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke` exit 0. Pendente operacional: reenviar convite expirado.
- [x] Validacao GEO/match publicada em 2026-06-05 no commit `e31981b`: `POST /v1/match` usa lat/lng do cliente e PostGIS; eventos recentes de producao com `distanceKm=27.9` foram associados a advogados de Brasilia/DF cuja coordenada persistida veio de fallback amplo do provider (`cep_centroid` com baixa confianca). Backend agora bloqueia `cep_centroid + confidence=low` como coordenada elegivel para match/aprovacao e deixa geocode admin como recuperavel/coordenada pendente. Amanda Silva e Israel Gomes foram corrigidos na base de producao para a referencia de bairro de Samambaia; aprovados afetados ficaram com offset `0 km` contra a referencia. Gates: `npx vitest run tests/geocoding.test.ts tests/app.test.ts` exit 0, `npm run typecheck` exit 0, `npm run harness` exit 0, smoke especifico Railway OK e `prod:smoke` Railway exit 0.
- [x] Spec 010 backend publicada em 2026-06-04 no commit `777dd5b`: `GET /v1/lawyers/:id` passou a aceitar role `lawyer` com a mesma allowlist publica segura; `POST /v1/prayer-requests` passou a aceitar role `lawyer`, sem ecoar texto nem `clientProfileId`. Gates: `npm run harness` exit 0 com 65 testes, build, migration dry-run e smoke local; Railway `prod:smoke` exit 0 validou oracao advogado `201`, admin `403`, cliente `201` e limpeza de 3 pedidos neutros.
- [x] Ajuste publicado em 2026-06-04 no commit `ac06577`: resposta `matched` de `POST /v1/match` passou a incluir `avatarUrl` e `coverUrl` opcionais do advogado indicado, preservando a allowlist sem CEP/endereco/coordenada/email interno. `GET /v1/partner-logos` segue publico para o rodape mobile. Gates: `npm run test`, `npm run smoke` e `npm run harness` exit 0.

## Producao (Railway)

- URL publica: `https://advogado-back-production.up.railway.app` (HTTPS).
- Deploy via GitHub `meuadvogado2026/Advogado-back` (branch `main`), redeploy automatico a cada push.
- Node 22 exigido (`engines`/`.nvmrc`): supabase-js/realtime quebra em Node 20 por falta de WebSocket nativo.
- `PORT=8080` fixada nas Variables; demais envs (NODE_ENV=production, SUPABASE_URL/ANON/SERVICE_ROLE, GEOCODING_PROVIDER=nominatim) setadas no painel.
- Validado e2e com `npm run prod:smoke` (HTTP real contra a URL): /health 200, 6 areas, match SP/civil matched, perfil cliente 200 com allowlist segura, perfil sem token 401, SP/criminal empty, match sem token 401, admin geocode/cep 200 (persistence=supabase), admin lawyers 200, dashboard advogado 401/403/200 e prayer requests 401/403/422/201 sem ecoar texto; match_events e prayer_requests neutros do smoke limpos.
- Parte 2 publicada na Railway apos push pela conta correta `meuadvogado2026`; checagem redigida confirmou campos visuais opcionais em `GET /v1/lawyers/:id` e `forbiddenFieldCount=0`.
- Bugfix publicado no commit `60d90ce`: `POST /v1/match` nao retorna 500 se a persistencia de `match_events` falhar; a rota registra log sem coordenada/token e preserva a resposta para o cliente. `prod:smoke` pos-push passou contra Railway.
- Cadastro cliente publicado no commit `45ec1dc`: `POST /v1/auth/signup-client` retornou `422` para payload invalido, `201` para usuario descartavel real, criou Supabase Auth + `profiles.role=client`, login Supabase Auth retornou `200`, `GET /v1/me` retornou `role=client` e cleanup de Auth/profile foi concluido sem expor senha, token ou service role.
- Admin operacional ampliado publicado no commit `a0067c4`: `POST /v1/admin/lawyer-media`, `GET /v1/admin/prayer-requests`, `GET /v1/admin/users` e `PATCH /v1/admin/users/:id` publicados no Railway. Smoke publico validou `/health` `200`, endpoints admin novos sem token `401` e CORS `204` para Vercel; smoke autenticado assistido validou status persistente de advogado, upload de imagem, oracoes, usuarios e bloqueio/desbloqueio de usuario descartavel seguro com limpeza.
- Perfil publico do advogado com redes sociais publicado no commit `c29d5db`: `GET /v1/lawyers/:id` retorna links sociais opcionais seguros (`instagramUrl`, `linkedinUrl`, `facebookUrl`, `websiteUrl`) na allowlist publica. Migrations `0005_admin_prayers_partners.sql` e `0006_lawyer_social_links.sql` aplicadas/verificadas no Supabase.
- Gate final da publicacao social em 2026-06-04: `npm run harness` exit 0, Railway refletiu o commit novo com as chaves sociais no perfil publico e `PROD_BASE_URL=https://advogado-back-production.up.railway.app npm run prod:smoke` exit 0.
- Bugfix publicado em 2026-06-04 no commit `5a0db3e`: aprovacao de advogado legado sem coordenada agora tenta re-geocodificar automaticamente usando o CEP ja salvo antes de bloquear; quando Nominatim nao encontra o endereco completo, o provider tenta cidade/UF como centroide recuperavel. Causa confirmada em producao: `PATCH /v1/admin/lawyers/:id` com apenas `{ "status": "approved" }` retornava `422` porque o advogado tinha CEP salvo, cidade/UF ausentes e `officeLat/officeLng` nulos; a consulta direta do CEP retornava cidade/UF, mas sem coordenada no endereco completo. Backend `npm run harness` exit 0 com 65 testes. Smoke autenticado em producao pos-Railway aprovou o advogado real na 3a tentativa e confirmou status `approved`, cidade/UF e coordenada persistidos, sem registrar CEP, token, service role ou coordenada.

## Concluido

- [x] Documentacao inicial do backend criada.
- [x] Responsabilidades da API definidas.
- [x] Decisao de backend entre apps e Supabase registrada.
- [x] Scaffold Fastify + TypeScript + Zod criado.
- [x] Healthcheck local executavel criado.
- [x] Contratos iniciais em `openapi.yaml` e schemas Zod criados.
- [x] Modulo geocoding abstrato stub/cacheado criado.
- [x] Modulo match stubado criado.
- [x] Migration Supabase/PostGIS rascunhada em `src/db/migrations/0001_foundation_postgis.sql`.
- [x] Harness CLI e smoke local criados.
- [x] SDK Supabase configurado no backend.
- [x] Middleware Bearer token + role guard implementado.
- [x] Rotas admin protegidas por role `admin`.
- [x] Repositories para profiles, legal_specialties, lawyer_profiles, lawyer_specialties e audit_logs criados.
- [x] Migration revisada para enums idempotentes e seed seguro de areas juridicas.
- [x] Script `npm run migration:check` criado com dry-run estatico e aplicacao remota bloqueada por padrao.
- [x] Testes 401/403/422/200 principais criados.
- [x] Migration inicial aplicada manualmente no Supabase SQL Editor pelo usuario.
- [x] Harness backend validado com Supabase real apos migration aplicada.
- [x] Usuarios de teste sincronizados em `profiles`: admin, lawyer e client.
- [x] `lawyer_profiles` minimo aprovado criado para o usuario advogado de teste.
- [x] Smoke JWT real criado e executado com `npm run auth:smoke`.
- [x] Admin real validado com `200` em rota admin; advogado e cliente validados com `403`.
- [x] Ambiente backend passou a ser governado pela `.codex/` unica da raiz; copia local `Advogado 2.0 - back/.codex` removida.
- [x] Spec 006: `GET /v1/me` implementado para retornar identidade/role segura (`id`, `email`, `role`) sem token/service role/payload sensivel.
- [x] `POST /v1/auth/signup-client` implementado e publicado para cadastro publico de cliente: cria Supabase Auth via service role server-side, cria `profiles.role=client` com mesmo id e responde sem senha/token/segredo. Em modo memory, contrato e smoke passam sem Supabase real; em producao Railway, smoke real passou com cadastro descartavel, login, `/v1/me` e cleanup.
- [x] Spec 007: mecanismo backend de retencao de `match_events` implementado com comando `npm run retention:match-events`, dry-run padrao, retencao de 90 dias e apply bloqueado por confirmacao explicita.
- [x] Checagem publica Railway sem credenciais executada antes do redeploy para admin producao: `/health` `200`, `/v1/areas` `200`, `/v1/admin/lawyers` sem token `401`, `POST /v1/admin/geocode/cep` sem token `401`, mas `GET /v1/me` retornou `404`.
- [x] Commit backend `e621676` publicado no GitHub/Railway com `GET /v1/me` e fallback CORS de producao no codigo.
- [x] Rechecagem publica pos-publicacao: `/health` `200`, `/v1/areas` `200`, `/v1/me` sem token `401`; preflights de `/v1/me`, `/v1/admin/geocode/cep` e `/v1/admin/lawyers` `204`.
- [x] Commit backend `844c048` publicado no GitHub/Railway para garantir CORS da origem admin Vercel mesmo quando `CORS_ORIGINS` remoto sobrescreve o padrao.
- [x] Rechecagem publica pos-fix CORS: `/v1/areas`, `/v1/me`, `/v1/admin/geocode/cep` e `/v1/admin/lawyers` retornam `Access-Control-Allow-Origin` para `https://advogado20admin.vercel.app`.
- [x] Revalidacao publica pos-env admin Vercel: `/v1/areas` `200`, `/v1/me` sem token `401`, `POST /v1/admin/geocode/cep` sem token `401`, `POST /v1/admin/lawyers` sem token `401` e preflights `204`, todos com CORS para `https://advogado20admin.vercel.app`.
- [x] Smoke autenticado do admin publicado validou backend Railway para `POST /v1/admin/geocode/cep` e `POST /v1/admin/lawyers`; cadastro descartavel foi limpo via service role local e verificacao final ficou sem residuo.
- [x] Spec 008 Parte 2 implementada localmente: `GET /v1/lawyers/:id` ganhou campos opcionais `avatarUrl`, `coverUrl`, `miniBio`, `fullBio`, `yearsExperience`, `planLabel` e `emergencyAvailable` sem quebrar contrato; URLs visuais inseguras/invalidas viram `null`.
- [x] Perfil publico do advogado ganhou suporte local a redes sociais opcionais HTTPS: Instagram, LinkedIn, Facebook e site profissional, preservando a allowlist sem CEP/email/coordenadas.
- [x] Allowlist publica revalidada: perfil segue sem CEP, endereco completo, coordenada, email interno, status administrativo ou auditoria. Testes cobrem `401`, `403`, `404`, `200` e URL insegura normalizada.
- [x] Spec 008 Parte 3 implementada localmente: `GET /v1/lawyer/me/dashboard` com role `lawyer`, beneficios estaticos/seguros e metricas zeradas; `POST /v1/prayer-requests` com role `client`, validacao Zod, rate limit, anonimato e resposta sem ecoar texto.
- [x] Migration aditiva `0003_prayer_requests.sql` versionada, validada por `npm run migration:check` e aplicada manualmente pelo usuario no Supabase SQL Editor aprovado.
- [x] Harness backend passou em 2026-06-03 com typecheck, 45 testes, build, migration dry-run e smoke local.
- [x] Spec 008 Parte 3 publicada apos aplicacao manual de `0003_prayer_requests.sql` no Supabase pelo usuario. Commit backend `a5db016` publicado no Railway; sonda sem credenciais retornou `401` nos endpoints novos; `npm run prod:smoke` contra Railway passou com dashboard advogado e prayer requests validados por role/status, sem ecoar texto.
- [x] Retencao LGPD de `prayer_requests` implementada sem migration nova: `npm run retention:prayer-requests` roda em dry-run por padrao, usa retencao de 90 dias e exige `--apply` + `PRAYER_REQUESTS_RETENTION_CONFIRMATION=APPLY_PRAYER_REQUESTS_RETENTION` para expurgo destrutivo.
- [x] `prod:smoke` ajustado para limpar os `prayer_requests` neutros criados pelo proprio smoke; smoke Railway passou com `prayerRequestsDeleted=2`, sem ecoar texto nem `clientProfileId`.
- [x] Pacote de retencao de `prayer_requests` versionado e publicado no repo oficial pelo commit `5434baa` (`Implement prayer requests retention`); smoke Railway pos-push passou com limpeza de `match_events` e `prayer_requests` neutros criados no teste.
- [x] Spec 009 backend implementada localmente: `GET /v1/admin/lawyers` em modo Supabase agora hidrata `name`, `email`, `mainAreaId` e `secondaryAreaIds` via `profiles` e `lawyer_specialties`; `POST /v1/admin/lawyers` persiste `lawyer_specialties` com area principal/secundarias.
- [x] Harness backend da spec 009 passou com exit code 0: typecheck, 51 testes, build, migration dry-run e smoke local.
- [x] Bugfix do match publicado: falha de `match_events.record` nao bloqueia `matched`/`empty`; teste de regressao adicionado, harness backend exit 0 e `prod:smoke` Railway exit 0.
- [x] Harness backend do cadastro cliente passou em 2026-06-03: typecheck, 55 testes, build, migration dry-run e smoke local com signup publico sem token/senha na resposta.
- [x] Ciclo admin operacional ampliado implementado localmente: `POST /v1/admin/lawyer-media`, `GET /v1/admin/prayer-requests`, `GET /v1/admin/users` e `PATCH /v1/admin/users/:id`.
- [x] Migration aditiva `0004_admin_users_blocking.sql` versionada para `profiles.blocked_at`; auth real passa a rejeitar usuario bloqueado com `403`.
- [x] Status do advogado coberto por regressao: `PATCH /v1/admin/lawyers/:id` persiste a escolha e `GET /v1/admin/lawyers` reflete o status atualizado.
- [x] Harness backend do ciclo ampliado passou com exit 0: typecheck, 60 testes, build, migration dry-run incluindo `0004` e smoke local.
- [x] Migration `0004_admin_users_blocking.sql` aplicada manualmente no Supabase aprovado; verificacao REST redigida confirmou `profiles.blocked_at` existente (`HTTP 200`, `blockedAtExists=true`) e `npm run migration:check` seguiu OK.
- [x] Ciclo admin operacional ampliado publicado/validado em producao pelo commit backend `a0067c4`, com endpoints sem token retornando `401`, CORS Vercel OK e smoke autenticado assistido OK.
- [x] Melhorias publicadas em 2026-06-04 pelo commit `1565c23`: `PATCH /v1/admin/lawyers/:id` atualiza dados completos e persiste cidade/UF do CEP; `PATCH /v1/admin/prayer-requests/:id` marca `read`/`received`; `GET/POST /v1/admin/partner-logos`, `POST /v1/admin/partner-logo-media` e `GET /v1/partner-logos` foram criados. Migration `0005_admin_prayers_partners.sql` versionada; backend `npm run harness` exit 0 e smoke publico basico `/health` retornou 200.
- [x] Perfil do advogado com redes sociais publicado em 2026-06-04 pelo commit `c29d5db`; backend `npm run harness` exit 0 e `prod:smoke` Railway exit 0 apos aplicacao das migrations `0005` e `0006`.

## Match Real Geoespacial (spec 001)

- [x] Contrato final de `POST /v1/match` definido (`matched`/`empty`, `algorithmVersion: geo-nearest-v1`).
- [x] Auth de cliente exigida na rota (`401` sem token); `422` para payload invalido apos auth.
- [x] Fronteira `MatchRepository.findNearest` + `MatchEventRepository.record` (memory + supabase).
- [x] Impl memory com fixtures de coordenadas fixas + haversine para testes/smoke.
- [x] Impl supabase via RPC `match_nearest_lawyer` (PostGIS `ST_Distance`).
- [x] Migration `src/db/migrations/0002_match_nearest.sql` criada (funcao geoespacial).
- [x] Seed `src/db/seeds/001_match_fixtures.sql` com advogados aprovados e coordenadas fixas.
- [x] `migration:check` ajustado para iterar/validar todas as migrations de `src/db/migrations/` em ordem (0001 + 0002) e listar seeds de `src/db/seeds/`, mantendo dry-run estatico e apply remoto bloqueado por padrao.
- [x] Filtro de elegibilidade: `approved` + `office_location` + area compativel; raio via `MATCH_MAX_RADIUS_KM` (default 200km).
- [x] Evento de match grava coordenada no banco, nunca em logs (LGPD).
- [x] Testes 401/422/matched/empty/fora-do-raio passando; harness exit code 0; smoke valida matched (2.6km) com foto/capa e empty.
- [x] `0002_match_nearest.sql` + seed `001_match_fixtures.sql` aplicados manualmente no Supabase SQL Editor (Success).
- [x] Fixture adicional Dra. Carla Lima (Brasilia/Samambaia Sul, CEP 72309601, civil+familia) versionado no seed e aplicado.

## Admin Geocoding por CEP (spec 002 - backend)

- [x] `GeocodingProvider` real `NominatimGeocodingProvider`: BrasilAPI (CEP) + Nominatim (coordenada).
- [x] Cache TTL (CEP e coordenada) + rate limit serializado (intervalo minimo, politica Nominatim) no backend.
- [x] Factory `createGeocodingProvider(env)`: stub offline em test/`GEOCODING_PROVIDER=stub`, real caso contrario.
- [x] Endpoint `POST /v1/admin/geocode/cep` protegido por role admin (401/403), 422 para CEP invalido/nao encontrado, 503 para provider indisponivel, 200 com coordenada nula recuperavel quando endereco nao geocodifica.
- [x] Seguranca/PII: nunca loga CEP/stack; auditoria grava apenas cidade/estado/provider, sem CEP cru.
- [x] Testes: 401/403/422/200 do endpoint + unitarios do provider (CEP invalido, 404, provider indisponivel, sucesso, cache, sem resultado). Harness exit code 0 (22 testes).

## Em Andamento

- [x] Revalidar o match real contra Supabase (PostGIS) com token de cliente real (`scripts/match-smoke.ts`: matched SP/civil 0km, empty SP/criminal, 401 sem token; match_events do smoke limpos via service role). Perna de GPS fisica tambem validada no APK preview em device Android real, sem fallback dev.
- [x] Persistir a coordenada geocodificada no `lawyer_profiles` no fluxo de cadastro/edicao admin: `lawyers.create`/`update` recebem `{ lat, lng }` e gravam `office_lat`, `office_lng` e `office_location = SRID=4326;POINT(lng lat)`. A rota geocodifica o CEP, passa a coordenada ao repo e bloqueia `status=approved` sem coordenada valida (422); `update` re-geocodifica quando o CEP muda. Testes: cadastro persiste coordenada, aprovacao sem coordenada bloqueada, aprovacao com re-geocode permitida. Harness exit code 0 (25 testes).
- [x] UI do formulario admin consumindo `POST /v1/admin/geocode/cep` (task 6 da spec 002), validada e2e com token admin real (`scripts/admin-form-smoke.ts`): geocode 200, list 200 `persistence=supabase`, create 201 + limpeza via service role, sem residuo.
- [x] Implementar `GET /v1/lawyers/:id` com allowlist cliente segura conforme spec 004.
- [x] Validar `GET /v1/lawyers/:id` com TDD `401`, `403`, `404`, `200`, Harness backend e smoke Supabase real sem campos proibidos.
- [x] Publicar `GET /v1/lawyers/:id` na Railway e validar por HTTP real com token cliente, allowlist estrita e limpeza de eventos.
- [x] Spec 007 implementada para TTL/anonimizacao de `match_events.client_location`, com recomendacao MVP de expurgo integral apos 90 dias.
- [x] Dry-run real de `npm run retention:match-events` passou com `matchedEvents=0`, `deletedEvents=0`, `applied=false`.
- [ ] Executar apply remoto real da spec 007 somente quando houver janela aprovada e necessidade operacional.
- [x] Apoiar spec 006 com contrato seguro de perfil/role (`GET /v1/me`) e harness backend exit 0.
- [x] Apoiar spec 008 Parte 3 localmente com dashboard advogado e pedido de oracao.
- [x] Apoiar painel admin com midia, oracoes e usuarios.
- [x] Apoiar melhorias locais do painel admin com edicao completa, oracao lida e parceiros.
- [x] Corrigir aprovacao de advogado legado sem coordenada persistida, recuperando coordenada pelo CEP salvo quando o status alvo for `approved`.

## Bloqueios

- Spec 006 admin login/sessao foi validada com smoke admin real local; para operar contra producao/Railway, repetir smoke proporcional no ambiente publicado.
- Backend Railway publicado agora contem `GET /v1/me` da spec 006 e retorna `401` sem token, como esperado.
- CORS para `https://advogado20admin.vercel.app` esta validado em producao apos commit `844c048`; o smoke autenticado do admin publicado fechou com limpeza. Negativo nao-admin publicado segue pendente apenas se houver credencial segura desse perfil.
- Apply destrutivo da spec 007 nao foi executado; comando exige `--apply` e `MATCH_EVENTS_RETENTION_CONFIRMATION=APPLY_MATCH_EVENTS_RETENTION`.
- `psql` nao esta disponivel no ambiente local; migrations dependem de aplicacao manual no SQL Editor.
- `0003_prayer_requests.sql` foi aplicada manualmente no Supabase aprovado pelo usuario. A retencao operacional de `prayer_requests` esta formalizada e testada; apply destrutivo real deve ocorrer somente em janela aprovada quando houver pedidos antigos elegiveis.
- Admin operacional ampliado esta publicado e validado em producao. `0004_admin_users_blocking.sql` foi aplicada manualmente pelo usuario no Supabase SQL Editor aprovado; verificacao REST redigida confirmou `profiles.blocked_at` existente (`200`, `blockedAtExists=true`).
- Melhorias de edicao/oracao/parceiros ja tiveram codigo publicado e a migration `0005_admin_prayers_partners.sql` foi aplicada em producao; `prod:smoke` voltou a passar incluindo `prayer_requests`.
- Provider real BrasilAPI + Nominatim so e exercitado fora de teste (testes usam stub/fetch mockado); validar contra os servicos reais exige `GEOCODING_PROVIDER=nominatim` e rede.
- Proximos ciclos devem ser iniciados pela raiz do projeto para carregar a governanca central `.codex/` e specs em `.codex/specs/`.
- Cadastro cliente esta publicado e validado no backend Railway. Se o APK/mobile em uso nao contiver a UI nova, o rebuild/publicacao mobile deve ocorrer em ciclo separado.

## Proximo Passo

Redirect Supabase de primeiro acesso esta corrigido e validado por sonda redigida:
links com `redirectTo` apontam para `advogado20admin.vercel.app/primeiro-acesso`. Falta
apenas o smoke humano de definir senha a partir de convite recebido em e-mail real valido.


## SPEC-020 - Dominio admin (2026-11-14)

CORS inclui https://admin.advogado20.com.br e mantem origin Vercel durante transicao, inclusive com override legado. Preflight authorization validado e origin malicioso rejeitado. Sem migrations. Harness local OK; publicacao e smoke remoto em andamento.


## SPEC-021 - Gestao administrativa / 2026-11-14

GET /v1/admin/cities aceita includeInactive=true apenas para admin; padrao preserva ativos e catalogo publico permanece filtrado. Reativacao via PATCH /v1/admin/cities/:id com active=true preserva identidade e coordenadas. POST antigo mantem compatibilidade; admin novo solicita escolha antes de PATCH. Harness112 testes/tipos/build/17 migrations estaticas/smoke OK. Sem migration ou exclusao de dados. Consulta real confirmou Sao Paulo/SP como cidade ativa preexistente.


## SPEC-022 - Dashboard e consulta por estado / 2026-11-14

GET /v1/admin/dashboard exige role admin e retorna somente agregados com Cache-Control private/no-store. Snapshot minimal de profiles/lawyer_profiles/cities/states percorre todas as paginas porID, count exact e tamanho efetivo devolvido. Service separa usuarios do app (client+lawyer, sem admin), clientes, contaslawyer, novos30dias, cadastros porstatus, elegiveis e cidades/regioes/UF. Regiao usa cidade de atendimento, nao OAB/localizacao de cliente; Nao informado incluido no denominador. Erro parcial retorna502, nao zero. Sem migration. Harness131 testes/tipos/build/smoke OK; publicar antesadmin.


## SPEC-023 - Operacao no dashboard / 2026-11-14

CON-022 recebe operations.prayers(total,pending,read,readPercentage), partners e benefits(total,active,inactive,activePercentage). Snapshot repo conta apenas HEAD/count exact porstatus e active; nao carrega texto/autor/midia/descricao. Sem limite de primeira pagina e sem migration. Status de oracao continuam received/read, como confirmado pelo usuario; lida nao e respondida. Qualquer erro no contador aborta snapshot502. Memoria tem mesmo contrato. Harness137 testes/tipos/build/smoke OK.

## SPEC-024 - Acesso seguro / 2026-11-15

Estado: EM_VALIDACAO; nao homologado. Fonte em worktree `.codex-auth-024`, branch `feat/secure-auth-resend`, preservando checkout original.
Recuperacao e convite por link oficial Supabase, enviado via API Resend no backend. Nenhuma senha em e-mail. Formulario consome token_hash recovery apenas no POST; nenhum JWT de recuperacao entregue ao app/browser. API aditiva `/v1/auth/password-recovery` e `/v1/auth/password-reset`; reenvio admin preserva identidade. Sem nova migration. API antes web/mobile, com smoke e rollback de app/web antes de remover contratos.
Harness e limites em AUTH_LINKS.md; evidencias gerais `../../harness-results/spec024-acesso-seguro-resend.md` a partir do worktree. Aceitacao pelo provedor nao comprova recebimento. Android/APK, Google real, configuracao e entrega Resend ainda precisam de prova. Nao e 10/10 nem aprovacao Play.

## Continuidade SPEC-024 - 2026-11-15
Preparacao de PR e CI independente por repositorio. Adicionado quality.yml com Node22/npmci/Harness/audit-high e artefatos, permissoes somente leitura, sem credenciais/runtimeproducao/migrationsremotas. Sem deploy por este workflow. Resultados remotos e configuracao de envio/Android continuam a validar.

### PR e CI remoto - 2026-11-15
PR rascunho: https://github.com/meuadvogado2026/Advogado-back/pull/9. CI Node22/Linux do candidato passou (run43721752073), com npmci, Harness e audit-high; artefatos baixados na raiz harness-results/spec024-ci-back. Producao ainda nao atualizada. Confirmacao de AUTH_IP_SOURCE no Runtime e prova de envio/recebimento/Android continuam pendentes. CI e revisao de candidato, nao homologacao de produto.

## Validacao de producao e ajuste de mensagens - 2026-11-15

API PR9/5129316 publicada; admin PR6/05a9d6f publicado com headers de autenticacao. Prova direta contra API hospedada confirmou reset/login novo/senha antiga rejeitada/replay/refresh/identidade e cleanup. Recebimento real observado em Gmail para aliases de teste. Gmail agrupou templates identicos e ocultou o corpo mais recente, deixando um botao de fixture anterior ja encerrada; fluxo humano retornou401. Retry completo ainda precisa de prova.

Correcao do template: assunto com referencia aleatoria nao secreta, horario de Brasilia e aviso de usar a solicitacao mais recente antes do botao. A referencia e apenas identificador de tentativa/idempotencia, nunca credencial ou token de Auth. Retry do mesmo envio mantem mesmo assunto/payload/chave; reenvio autorizado cria nova referencia. TEST-242 em passwordRecovery.test.ts cobre distincao; Harness deve passar antes de publicar. scripts/auth024-production-proof-smoke.ts e opt-in, usa somente conta descartavel autorizada, API real e cleanup; nao envia email nem homologa recebimento sozinho.

Tentativa de cadastro advogado com CEP70040900 foi recusada422 porque CEPnaoexiste no provider; diagnostico de IDs passou e CEP01001000 respondeu200. Corrigir somente fixture de QA, sem alterar validacao/geocoding. Android/APK continuam bloqueados ate sucesso real de email/convite.


## Continuidade Auth024 - 2026-11-15 / validacao humana

API publicada em PR9/5129316 e PR10/510be2e; health authRelease secure-links-20261115-r2. Prova controlada hospedada confirmou reset/login novo/senha antiga/replay/refresh e cleanup. Usuario confirmou troca e login no painel do advogado; identidade desse relato ainda nao reconciliada com fixture cliente do Harness. Convite inicial real HTTP201/Resend accepted em15/11/2026 13h29 Brasilia, para advogado descartavel draft e fora do match. Recebimento/primeiro acesso/reenvio aguardam prova humana. Nao confundir accepted com entregue. Android/Google seguem pendentes.


### Esclarecimento confirmado pelo usuario - 2026-11-15

A troca de senha e o login normal no painel do advogado foram na conta de advogado ja existente do usuario. Essa prova humana nao pertence ao alias descartavel client do Harness. Recebimento/troca/login de advogado existente confirmados pelo usuario; ID/role dessa conta nao foram aferidos pelo Harness. A fixture cliente possui provas independentes de dominio/senha antiga recusada. Primeiro acesso do novo advogado descartavel enviado as13h29 ainda aguarda confirmacao; nao reenviar/invalidar esse link antes do teste humano. Android/Google/APK seguem pendentes.


### Encerramento de fixtures e preview autorizado - 2026-11-15

Usuario pediu seguir e aprovou o fluxo da conta existente; primeiro acesso humano da fixture permanece nao testado. Reenvio real HTTP200/Resend accepted com identidade preservada; nao e prova de recebimento. Fixtures client/lawyer removidas com ownership e ausencia Auth/dominio verificados, evidencia raiz spec024-live-final-cleanup.json. Proximo passo APK preview0.1.1/vc8 para validar Android; nenhum AAB/Play/landing publicado.


## Correcao de codificacao antes da entrega - 2026-11-15

Inspecao estrita UTF-8 detectou bytes CP1252 isolados em mensagens Auth de mobile/PasswordAccessScreen, admin/App e back/adminLawyers/routes. Corrigidos apenas esses bytes, preservando contratos/comportamento. Prova inicial: decode UTF-8 falhou; apos correcao todos os fontes/tests/scripts ts/tsx/json/css dos worktrees decodificam sem erro. Harness completo repetido nos tres. Build vc8 cancelado antes de disponibilizacao para evitar texto corrompido. Proximo candidato vc9 (vc8 ja observado no inventario), mesma assinatura/package. Teste Android sera manual pelo usuario, conforme escolha expressa.

## Banner aprovado — implementação local 2026-11-15

Branch feat/email-banner-approved (base cde452d): AuthMailer inclui assets/email/advogado20-email-compacto-1200x240.png via CID, com HTML responsivo, alt e conteúdo essencial em texto. Aplica-se a recuperação/primeiro acesso e convites/reenvios. Harness Node22 PASS:162testes, tipos, build, migrationdryrun e smoke. Smoke do dist em600/360 e semimagem PASS; evidências na raiz geral harness-results/email-banner/. Não publicado nem enviado a destinatário real. Não encerra gates Android/Google/convite humano existentes.
