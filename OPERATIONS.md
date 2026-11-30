# Backend Operations - Advogado 2.0

**Hospedagem alvo:** Railway

## Ambientes

- Local.
- Staging.
- Production.

## Variaveis

- `SUPABASE_URL`.
- `SUPABASE_ANON_KEY`, publica, quando necessario para clientes/ferramentas.
- `SUPABASE_SERVICE_ROLE_KEY`.
- `SUPABASE_DB_URL` somente para migration controlada.
- `APPLY_REMOTE_MIGRATIONS=false` por padrao.
- `MIGRATION_CONFIRMATION` somente no momento de aplicar migration.
- `GEOCODING_PROVIDER`.
- `NOMINATIM_BASE_URL`.
- `BRASILAPI_BASE_URL`.
- `CORS_ORIGINS`.
- Rate limit config.

Ver `.env.example`.

O backend carrega primeiro `.env` da raiz do workspace e depois `.env` local do backend, se existir. Valores locais sobrescrevem os da raiz.

## Deploy

- Deploy staging antes de producao.
- Healthcheck obrigatorio.
- Migrations controladas.

## Smoke Pos-Deploy

- `GET /health`.
- Auth valida token.
- Match com seed.
- Admin geocode com CEP valido.

## Migration

Padrao seguro:

- `npm run migration:check`

Aplicacao remota exige comando explicito, confirmacao explicita e `psql` disponivel:

- `npm run migration:apply`
- `APPLY_REMOTE_MIGRATIONS=true`
- `MIGRATION_CONFIRMATION=APPLY_ADVOGADO_20_FOUNDATION`
- `SUPABASE_DB_URL` configurado somente no ambiente seguro.

## Seeds De Teste

`npm run seed:test-users` sincroniza os tres usuarios de teste do Supabase Auth com `profiles`:

- `admin@advogado20.com` -> `admin`
- `advogado@advogado20.com` -> `lawyer`
- `usuario@advogado20.com` -> `client`

O script tambem cria/atualiza um `lawyer_profiles` minimo aprovado para o usuario advogado.

`npm run auth:smoke` le `../Credenciais para testes.txt`, faz login via Supabase Auth e valida permissoes reais:

- admin -> `GET /v1/admin/lawyers` retorna `200`.
- advogado -> `403`.
- cliente -> `403`.

O script nao imprime senhas nem JWTs.

## Rollback

- API versionada.
- Migration rollback documentado.
- Railway rollback quando aplicavel.


## Release de privacidade 2026-11-14

Aplicar src/db/migrations/0017_match_events_no_client_location.sql antes do deploy. App Platform: Node 22, npm run build, npm start, porta 8080, HOST=0.0.0.0, NPM_CONFIG_PRODUCTION=false no build e chave sb_secret somente no runtime. URL ativa https://advogado20-app-wlrbq.ondigitalocean.app. Forward-fix mantendo a protecao de privacidade.


## SPEC-020 - Dominio admin (2026-11-14)

CORS inclui https://admin.advogado20.com.br e mantem origin Vercel durante transicao, inclusive com override legado. Preflight authorization validado e origin malicioso rejeitado. Sem migrations. Harness local OK; publicacao e smoke remoto em andamento.


## SPEC-021 - Gestao administrativa / 2026-11-14

GET /v1/admin/cities aceita includeInactive=true apenas para admin; padrao preserva ativos e catalogo publico permanece filtrado. Reativacao via PATCH /v1/admin/cities/:id com active=true preserva identidade e coordenadas. POST antigo mantem compatibilidade; admin novo solicita escolha antes de PATCH. Harness112 testes/tipos/build/17 migrations estaticas/smoke OK. Sem migration ou exclusao de dados. Consulta real confirmou Sao Paulo/SP como cidade ativa preexistente.


## SPEC-022 - Dashboard e consulta por estado / 2026-11-14

GET /v1/admin/dashboard exige role admin e retorna somente agregados com Cache-Control private/no-store. Snapshot minimal de profiles/lawyer_profiles/cities/states percorre todas as paginas porID, count exact e tamanho efetivo devolvido. Service separa usuarios do app (client+lawyer, sem admin), clientes, contaslawyer, novos30dias, cadastros porstatus, elegiveis e cidades/regioes/UF. Regiao usa cidade de atendimento, nao OAB/localizacao de cliente; Nao informado incluido no denominador. Erro parcial retorna502, nao zero. Sem migration. Harness131 testes/tipos/build/smoke OK; publicar antesadmin.


## SPEC-023 - Operacao no dashboard / 2026-11-14

CON-022 recebe operations.prayers(total,pending,read,readPercentage), partners e benefits(total,active,inactive,activePercentage). Snapshot repo conta apenas HEAD/count exact porstatus e active; nao carrega texto/autor/midia/descricao. Sem limite de primeira pagina e sem migration. Status de oracao continuam received/read, como confirmado pelo usuario; lida nao e respondida. Qualquer erro no contador aborta snapshot502. Memoria tem mesmo contrato. Harness137 testes/tipos/build/smoke OK.

## SPEC-024
Consultar AUTH_LINKS.md para envs, rollout/rollback, limites de fila/replicas e gates de recebimento/Android. Nenhum MX/SMTP alterado.

SPEC-024: candidato no PR https://github.com/meuadvogado2026/Advogado-back/pull/9; CI remoto de Harness/audit passou. Publicar API antes de web/mobile somente apos confirmar AUTH_IP_SOURCE=digitalocean emRun time. Browser nao conseguiu salvar por verificacaoURL; doctl401. Nao presumir recebimento nem atualizar landing/APK ainda.

## Validacao de producao e ajuste de mensagens - 2026-11-15

API PR9/5129316 publicada; admin PR6/05a9d6f publicado com headers de autenticacao. Prova direta contra API hospedada confirmou reset/login novo/senha antiga rejeitada/replay/refresh/identidade e cleanup. Recebimento real observado em Gmail para aliases de teste. Gmail agrupou templates identicos e ocultou o corpo mais recente, deixando um botao de fixture anterior ja encerrada; fluxo humano retornou401. Retry completo ainda precisa de prova.

Correcao do template: assunto com referencia aleatoria nao secreta, horario de Brasilia e aviso de usar a solicitacao mais recente antes do botao. A referencia e apenas identificador de tentativa/idempotencia, nunca credencial ou token de Auth. Retry do mesmo envio mantem mesmo assunto/payload/chave; reenvio autorizado cria nova referencia. TEST-242 em passwordRecovery.test.ts cobre distincao; Harness deve passar antes de publicar. scripts/auth024-production-proof-smoke.ts e opt-in, usa somente conta descartavel autorizada, API real e cleanup; nao envia email nem homologa recebimento sozinho.

Tentativa de cadastro advogado com CEP70040900 foi recusada422 porque CEPnaoexiste no provider; diagnostico de IDs passou e CEP01001000 respondeu200. Corrigir somente fixture de QA, sem alterar validacao/geocoding. Android/APK continuam bloqueados ate sucesso real de email/convite.

## Assets dos e-mails Auth — 2026-11-15

Distribuir assets/email/ junto de dist/. O compacto aprovado é lido relativamente ao módulo em src e dist e enviado em attachments com content_id, referenciado pelo HTML cid:. Não requer nova variável, hospedagem pública ou migração. O PNG principal fica disponível para futuras comunicações e não é anexado aos e-mailsAuth atuais. Alt e plaintext preservam identificação quando imagens não aparecem. Rollback: reverter integração. Antes de publicar, conferir assets presentes no artefato; recebimento real e renderização em Gmail/Outlook continuam validações externas separadas.

## SPEC-026 - exclusao recuperavel local

Consultar ACCOUNT_DELETION.md para migration0018, flagdesligada, novoexecutor request-id, limites de manifesto/ownership, rollout/rollback e provas de staging pendentes. Nao executar o script antigo porprofile-id nem marcar completed manualmente. Nenhuma migration/deploy/exclusao real realizada neste ciclo.
