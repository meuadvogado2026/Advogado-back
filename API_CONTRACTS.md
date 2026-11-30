# Backend API Contracts - Advogado 2.0

**Estado:** auth/roles versionado em `openapi.yaml`  
**Versao:** `/v1`

## Spec 012 - Catalogo E Busca Por Cidade

- `GET /v1/states` e `GET /v1/states/:stateId/cities`: somente ativos e com ao menos um advogado elegivel para busca por cidade. O catalogo geografico nao filtra por area juridica; `areaIds` em query e ignorado por compatibilidade com clientes antigos.
- CRUD `/v1/admin/states` e `/v1/admin/cities`: role `admin`; listagens retornam
  somente ativos; vinculo bloqueia delete; cidade nao exige centroide na UI.
- `POST` de estado/cidade reativa o registro existente quando a chave unica esta
  inativa. Duplicata ativa continua retornando `409`.
- `POST/PATCH /v1/admin/lawyers`: aceita estado/cidade, coordenada manual e disponibilidade.
- `POST /v1/match/by-city`: autenticado, `pageSize=5`, sem coordenada do cliente, sem metrica de distancia, `algorithmVersion=city-list-v1`.
- `POST /v1/match` permanece com o contrato GPS existente.

Resposta resumida de `POST /v1/match/by-city`:

```json
{
  "status": "matched",
  "lawyers": [
    {
      "id": "...",
      "name": "...",
      "whatsapp": "...",
      "city": "Taguatinga",
      "state": "DF",
      "areaIds": ["..."],
      "avatarUrl": null,
      "coverUrl": null
    }
  ],
  "pagination": { "page": 1, "pageSize": 5, "total": 1, "totalPages": 1 },
  "algorithmVersion": "city-list-v1"
}
```

## Public/Health

- `GET /health`

## Auth/Profile

- `POST /v1/auth/signup-client` - cadastro publico de cliente; cria Supabase Auth + `profiles.role=client` no backend
- `POST /v1/auth/oauth-client/complete` - finaliza Google OAuth validando Bearer Supabase Auth no backend; login exige `profiles` existente e cadastro explicito pode criar `profiles.role=client`
- `POST /v1/auth/change-password` - troca senha do usuario autenticado via backend; nao retorna senha/token
- `GET /v1/me` - valida identidade/role e retorna estado seguro de primeiro acesso (`mustChangePassword`, `firstLoginCompletedAt`)
- `PATCH /v1/me`

## Cliente

- `GET /v1/areas`
- `POST /v1/match` - exige Bearer token (`client` ou `admin`); ver contrato abaixo
- `GET /v1/lawyers/:id` - implementado na spec 004; exige Bearer token (`client`, `lawyer` ou `admin`)
- `GET /v1/partner-logos` - lista publica segura de logos ativas para rodape da Home mobile
- `POST /v1/prayer-requests` - implementado na spec 008 Parte 3 e ampliado na spec 010; exige Bearer token `client` ou `lawyer`
- `POST /v1/lawyers/:id/events` - registra insight seguro (`profile_view` ou `whatsapp_click`) sem telefone, mensagem, coordenada ou URL externa
- `POST /v1/lawyers/:id/urgent-calls`

## Advogado

- `GET /v1/lawyer/me/dashboard` - exige Bearer token `lawyer`; inclui beneficios ativos cadastrados pelo admin
- `GET /v1/lawyer/vip-card`

## Admin

- `GET /v1/admin/dashboard`
- `GET /v1/admin/lawyers` - exige Bearer token com role `admin`
- `POST /v1/admin/lawyers` - exige Bearer token com role `admin`
- `POST /v1/admin/lawyers/:id/access-invite` - ativa convite de primeiro acesso para advogado legado
- `GET /v1/admin/lawyers/:id`
- `PATCH /v1/admin/lawyers/:id` - exige Bearer token com role `admin`
- `PATCH /v1/admin/lawyers/:id/status`
- `POST /v1/admin/geocode/cep`
- `POST /v1/admin/lawyer-media` - upload server-side de foto/capa do advogado
- `GET /v1/admin/prayer-requests` - leitura operacional dos pedidos de oracao
- `PATCH /v1/admin/prayer-requests/:id` - marca pedido como `read`/`received`
- `GET /v1/admin/partner-logos` - listagem operacional de logos de parceiros
- `POST /v1/admin/partner-logo-media` - upload server-side de logo de parceiro
- `POST /v1/admin/partner-logos` - cadastro de parceiro com logo HTTPS
- `GET /v1/admin/benefits` - lista beneficios cadastrados
- `POST /v1/admin/benefits` - cadastra beneficio do painel do advogado
- `PATCH /v1/admin/benefits/:id` - edita beneficio
- `DELETE /v1/admin/benefits/:id` - remove beneficio
- `GET /v1/admin/users` - listagem segura de usuarios cadastrados
- `PATCH /v1/admin/users/:id` - bloqueio/desbloqueio de usuario
- `GET /v1/admin/urgent-calls`
- `PATCH /v1/admin/urgent-calls/:id`
- `CRUD /v1/admin/benefits`
- `CRUD /v1/admin/partners`

## GET /v1/admin/lawyers (spec 009)

Requer `Authorization: Bearer <token>` com role `admin`. Retorna lista operacional
segura para o painel administrativo, sem CEP completo, coordenada exata, token, senha
ou payload sensivel.

Resposta `200`:

```json
{
  "lawyers": [
    {
      "id": "...",
      "name": "...",
      "email": "...",
      "oab": "123456/SP",
      "status": "pending",
      "officeCity": "Sao Paulo",
      "officeState": "SP",
      "mainAreaId": "...",
      "secondaryAreaIds": ["..."],
      "createdAt": "2026-06-03T00:00:00Z"
    }
  ]
}
```

Em modo Supabase, o repositorio hidrata `name`, `email`, imagens seguras e areas a
partir de `profiles` e `lawyer_specialties`; `POST /v1/admin/lawyers` persiste area
principal/secundarias em `lawyer_specialties`. A regra de aprovacao continua bloqueando
`approved` sem coordenada valida.

No fluxo atual, `POST /v1/admin/lawyers` tambem provisiona acesso do advogado no
Supabase Auth via convite por e-mail. A resposta inclui apenas estado operacional:

```json
{ "access": { "status": "invited", "delivery": "email", "invitedAt": "2026-06-05T00:00:00Z" } }
```

Senha, token, refresh token, action link e service role nunca sao retornados. Em modo
`memory`, `delivery` vem como `simulated`. Para advogados legados sem Auth vinculado,
`POST /v1/admin/lawyers/:id/access-invite` cria o convite e revincula o `profile_id`
ao `auth.users.id` por RPC transacional.

O convite usa `LAWYER_INVITE_REDIRECT_URL` (padrao:
`https://advogado20admin.vercel.app/primeiro-acesso`) para evitar o Site URL global do
Supabase apontar para `localhost`. Esse URL precisa estar permitido em Auth Redirect
URLs no painel do Supabase.

`PATCH /v1/admin/lawyers/:id` aceita os mesmos campos do cadastro de advogado para
edicao operacional. Quando `officeCep` e enviado, a rota reconsulta o CEP, persiste
`officeCity`/`officeState` e atualiza coordenada/PostGIS quando houver geocoding
valido. Nome, email, WhatsApp, foto e capa sao atualizados em `profiles`; OAB, bio,
status, endereco e especialidades permanecem em `lawyer_profiles`/`lawyer_specialties`.

## Admin operacional - midia, oracoes e usuarios

`POST /v1/admin/lawyer-media` requer role `admin` e recebe:

```json
{ "kind": "avatar", "fileName": "perfil.png", "mimeType": "image/png", "base64Data": "..." }
```

Aceita apenas `image/jpeg`, `image/png` e `image/webp`; rejeita arquivos acima de
2MB e armazena por repository backend, sem acesso direto do admin ao Supabase.

`GET /v1/admin/prayer-requests` retorna os ultimos pedidos para operacao admin:

```json
{ "requests": [{ "id": "...", "message": "...", "anonymous": true, "status": "received", "createdAt": "...", "readAt": null }] }
```

`PATCH /v1/admin/prayer-requests/:id` recebe `{ "status": "read" }` ou
`{ "status": "received" }`. Ao marcar como lida, `readAt` e preenchido. O texto segue
visivel apenas para admin autenticado e nao e ecoado na rota publica de envio.

`POST /v1/admin/partner-logo-media` recebe `{ "kind": "partnerLogo", "fileName": "...", "mimeType": "image/png", "base64Data": "..." }`,
aceita JPG/PNG/WebP ate 2MB e retorna URL publica segura. `POST /v1/admin/partner-logos`
salva `{ "name": "...", "logoUrl": "https://...", "websiteUrl": null, "active": true }`.
`GET /v1/partner-logos` retorna somente parceiros ativos para consumo no rodape da Home mobile.

`GET /v1/admin/users` retorna usuarios cadastrados com identidade operacional,
role, telefone opcional, status de bloqueio e vinculo de advogado quando existir.
`PATCH /v1/admin/users/:id` recebe `{ "blocked": true }` ou `{ "blocked": false }`.
Usuario bloqueado nao passa na autenticacao real (`GET /v1/me` e rotas autenticadas
respondem `403`). A propria sessao admin nao pode se bloquear.

## POST /v1/auth/signup-client

Rota publica para cadastro de cliente. O backend cria o usuario no Supabase Auth com
credencial server-side e cria o profile de dominio com `role=client`. Advogado segue
cadastrado somente pelo admin, mas recebe acesso por convite Auth administrado pelo backend.

Request:

```json
{ "name": "Cliente Nome", "email": "cliente@example.com", "password": "senha-segura" }
```

Resposta `201`:

```json
{ "user": { "id": "...", "email": "cliente@example.com", "role": "client" }, "persistence": "supabase" }
```

A resposta nunca retorna senha, token, refresh token ou service role. Payload invalido
responde `422`; sem service role no backend Supabase responde `503`.

## POST /v1/auth/oauth-client/complete

Rota autenticada por `Authorization: Bearer <supabase-access-token>` apos login Google
no Supabase Auth. O backend valida o token com Supabase server-side. Se ja existir
`profiles.id = auth.users.id`, retorna a identidade existente sem alterar `role`.
Para entrada/login, o app envia `createProfile: false`; se nao existir profile,
retorna `404 PROFILE_NOT_FOUND` e nao cria cadastro automatico. Para cadastro de
cliente pelo botao Google, o app envia `createProfile: true`; nesse caso, se nao
existir profile, o backend cria `profiles.role=client` usando o id/e-mail/nome do
usuario OAuth validado.

Request:

```json
{ "createProfile": false }
```

Cadastro Google explicito:

```json
{ "createProfile": true }
```

Resposta `200` quando o profile ja existir:

```json
{ "user": { "id": "...", "name": "Cliente Nome", "email": "cliente@example.com", "role": "client", "mustChangePassword": false, "firstLoginCompletedAt": null }, "persistence": "supabase" }
```

Resposta `201` quando `createProfile: true` cria o profile cliente:

```json
{ "user": { "id": "...", "name": "Cliente Nome", "email": "cliente@example.com", "role": "client" }, "persistence": "supabase" }
```

Nao retorna token, refresh token, segredo Google, provider token ou senha. Usuario
bloqueado recebe `403`. Usuario autenticado no Google sem cadastro no app recebe:

```json
{ "error": { "code": "PROFILE_NOT_FOUND", "message": "Cadastro nao encontrado para este login Google.", "details": [] } }
```

## POST /v1/match (match real geoespacial)

Requer `Authorization: Bearer <token>` (`client` ou `admin`). Sem token -> `401`.

Request:

```json
{ "lat": -23.55052, "lng": -46.633308, "accuracyM": 25, "areaIds": ["<area-id>"] }
```

- `lat`/`lng`: coordenada do cliente. `accuracyM`: precisao em metros (>0, <=5000).
- `areaIds`: ao menos uma area juridica. Payload invalido -> `422`.

Resposta `matched` (`200`):

```json
{
  "status": "matched",
  "lawyer": {
    "id": "...",
    "name": "...",
    "whatsapp": "...",
    "city": "...",
    "state": "...",
    "areaIds": ["..."],
    "avatarUrl": "https://cdn.example.com/avatar.jpg",
    "coverUrl": "https://cdn.example.com/capa.jpg"
  },
  "distanceKm": 2.6,
  "algorithmVersion": "geo-nearest-v1"
}
```

Resposta `empty` (`200`) quando nao ha advogado aprovado, compativel e dentro do raio:

```json
{ "status": "empty", "lawyer": null, "algorithmVersion": "geo-nearest-v1" }
```

Regras:

- Elegivel: advogado `approved`, com `office_location` e area compativel.
- Ordenado por distancia (PostGIS `ST_Distance`); raio maximo via `MATCH_MAX_RADIUS_KM` (default 200km).
- `lawyer` expoe apenas campos seguros; inclui `avatarUrl`/`coverUrl` HTTPS opcionais para a Home mobile e nunca CEP/endereco completo nem PII interna.
- Evento gravado em `match_events`; coordenada vai para o banco, nunca para logs.
- Spec 007 implementa a politica alvo de retencao: expurgo integral de eventos antigos apos 90 dias no MVP via `npm run retention:match-events`, com dry-run padrao e apply bloqueado por confirmacao explicita.

## GET /v1/lawyers/:id (spec 004, ampliado na spec 008 Parte 2)

Requer `Authorization: Bearer <token>` (`client`, `lawyer` ou `admin`). Retorna somente advogado
aprovado para cliente e responde `404` seguro quando o perfil nao existe ou nao esta
disponivel.

Resposta `200`:

```json
{
  "lawyer": {
    "id": "...",
    "name": "...",
    "oabNumber": "...",
    "oabState": "DF",
    "city": "Brasilia",
    "state": "DF",
    "areaIds": ["..."],
    "areas": [{ "id": "...", "name": "Direito Civil" }],
    "whatsapp": "...",
    "verified": true,
    "avatarUrl": "https://cdn.example.com/avatar.jpg",
    "coverUrl": "https://cdn.example.com/capa.jpg",
    "miniBio": "Atendimento consultivo em direito civil.",
    "fullBio": "Texto publico do perfil profissional.",
    "yearsExperience": null,
    "planLabel": null,
    "emergencyAvailable": false
  }
}
```

Campos visuais sao opcionais/aditivos. `avatarUrl` e `coverUrl` aceitam apenas HTTPS;
valor ausente, inseguro ou invalido deve virar `null`/fallback. Nao expor CEP, endereco
completo, coordenada, `office_location`, email, auditoria ou status interno. A distancia
nao pertence a esta resposta: quando houver match, segue como contexto efemero da
navegacao mobile.

## Padrao De Erro

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Mensagem segura",
    "details": []
  }
}
```

## GET /v1/me (spec 006)

Requer `Authorization: Bearer <token>`. Retorna somente identidade minima e role:

```json
{
  "user": {
    "id": "...",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```

Sem token -> `401`; token invalido -> `401`; perfil sem role autorizada -> `403`.
Nao retorna token, service role, dados de perfil completos ou payload sensivel.

## GET /v1/lawyer/me/dashboard (spec 008 Parte 3)

Requer `Authorization: Bearer <token>` com role `lawyer`. Cliente recebe `403`.

Resposta `200`:

```json
{
  "lawyer": {
    "id": "...",
    "name": "Dra. Nome",
    "oabNumber": "123456",
    "oabState": "SP",
    "avatarUrl": null,
    "coverUrl": null,
    "planLabel": "MVP interno",
    "verified": true
  },
  "metrics": { "profileViews": 0, "whatsappClicks": 0, "contacts": 0, "conversionRate": 0 },
  "benefits": [{ "id": "uuid", "title": "Desconto em software", "description": "...", "badge": "VIP", "redemptionUrl": "https://..." }]
}
```

Metricas sao agregadas de `lawyer_events` por RPC `lawyer_event_counts`, com janela padrao de 30 dias e resposta de uma linha para reduzir egress. Beneficios retornam somente registros ativos da tabela `benefits`.

## POST /v1/lawyers/:id/events

Requer `Authorization: Bearer <token>` com role `client`, `lawyer` ou `admin`.

Payload:

```json
{
  "eventType": "profile_view",
  "source": "mobile",
  "dedupeKey": "opcional-por-sessao-ou-dia"
}
```

`eventType`: `profile_view` ou `whatsapp_click`.
`source`: `mobile`, `landing`, `admin` ou `unknown`.

Resposta `201` quando gravado:

```json
{ "recorded": true }
```

Resposta `200` quando ignorado por deduplicacao:

```json
{ "recorded": false, "duplicate": true }
```

Nao salva telefone, mensagem de WhatsApp, URL externa, CEP, endereco completo ou coordenada.

## POST /v1/prayer-requests (spec 008 Parte 3)

Requer `Authorization: Bearer <token>` com role `client` ou `lawyer`. Admin recebe `403`.
Endpoint possui rate limit proporcional.

Request:

```json
{ "message": "Texto entre 20 e 500 caracteres", "anonymous": true }
```

Resposta `201`:

```json
{ "request": { "id": "...", "status": "received", "createdAt": "2026-06-03T00:00:00Z" } }
```

Regras: `anonymous=true` persiste `client_profile_id = null`; `anonymous=false` persiste
somente o profile id autenticado, seja cliente ou advogado no ciclo atual. A resposta nao ecoa o texto. Logs, harness e docs nao
devem registrar texto do pedido, token, telefone completo, coordenada ou payload sensivel.
Retencao operacional MVP: expurgo integral de `prayer_requests` antigos apos 90 dias via
`npm run retention:prayer-requests`, com dry-run padrao e apply bloqueado por confirmacao
explicita. O smoke de producao usa texto neutro e limpa os pedidos criados no proprio
teste.

## Observacao Da Fundacao

`POST /v1/match` agora retorna match real geoespacial (PostGIS) via repositorio, com `matched`/`empty` e auth de cliente. Rotas admin de advogados passam por auth/role e usam repositorios. Supabase real depende de env segura + aplicacao manual de `0002_match_nearest.sql` e seed `001_match_fixtures.sql`.

## Spec 006 - Login Admin

O painel admin deve validar sessao/role por contrato backend seguro, preferencialmente
`GET /v1/me`, retornando no maximo `id`, `email` e `role`. Rotas admin operacionais
continuam exigindo Bearer token com role `admin`. Nenhuma service role, token completo,
senha ou payload sensivel deve ser exposto ao admin, logs, docs ou harness.


## SPEC-026 — exclusao verificavel (candidato local)

POST /v1/account-deletion-requests preserva contrato mobile e idempotencia; suporta corpoJSON{} e tamanhozero explicito do preview atual. GET /v1/admin/account-deletion-requests acrescenta verifiedAt/needsRetry/needsMediaReview; profileId pode sernull no recibo e dados do titular sao limpos ao concluir. Manifesto/lease nao saem daAPI. PATCH completed manual retorna409; PATCH in_review mantido. POST /v1/admin/account-deletion-requests/:id/execute exigeadmin, confirmacao DELETE_ACCOUNT_AND_DATA e flagoperacional. Somente retorna completed com verificacao de pos-condicoes. Guia completo: ACCOUNT_DELETION.md. Nao publicado/aplicado neste ciclo.


## Candidato integrado / SPEC-025 — 2026-11-16
GET /v1/admin/users (legado e paginado) exclui role lawyer no servidor antes da busca, count e range. Não há parâmetro público para desligar o filtro. Admins e clientes, inclusive bloqueados, continuam listados; GET /v1/admin/lawyers e operações internas de bloqueio permanecem disponíveis com autorização administrativa.
