# Exclusão de conta verificável — SPEC-026

## SPEC-026 — Supabase staging real validado — 2026-11-15

Os cinco passos foram realizados na alternativa gratuita autorizada: Supabase separado dmeuiljtgaddqipnwqcw + API/admin locais emloopback, sem novaDigitalOcean. Preflight vazio/TLSverificado;001–018 aplicadas em transacao somente no staging; zero usuarios/perfis/objetos apos schema. Flagfalse testada antes da execucao. Auth real, Storage real, dados associados, reentrada aposAuth/domain, duasconexoes independentes e protecao de midia compartilhada/associacao concorrente passaram. AdminChromium executou contraAPIreal, sem mockbackend. Evidencias `harness-results/spec026-hosted-validation/REPORT.md`, hosted-validation.json(14checks), shared-media-validation.json(4checks), cleanup.json/shared-media-cleanup.json e screenshot scrubbed.

Fixtures com ownership e senhas somente emmemoria removidas; finalAuth0/perfis0/objetos0. API/admin locais encerrados; staging mantem schema/catalogo/bucketvazio/recibosminimizados. Sememails,semcustoadicional,semcommit/push/deploy/producao/novoAPK. Candidatos025/banner permanecemseparados. Estado: APROVADO_COM_RESSALVAS para staging. Ainda pendentes schema/drift/rollout deproducao, historico/orfaos/logs/backups/terceiros eAndroid/AAB/Play; nao declarar todosP0resolvidos. Relatorios locais anteriores preservados como historico, limitacao de apenasPGlite foi superada para estes casos de staging.


Estado: **IMPLEMENTADA E DEMONSTRADA LOCALMENTE / QUESTIONAR VALIDAÇÃO HOSPEDADA**. Nenhuma migration, exclusão real ou publicação foi executada neste ciclo. A flag `ACCOUNT_DELETION_ENABLED` fica `false` por padrão.

## Contrato

- `POST /v1/account-deletion-requests`: titular autenticado registra pedido idempotente; prazo operacional existente de15dias preservado. Aceita `{}` e pedidos sem corpo; compatibilidade restrita com JSON de tamanho explicitamente zero do APKvc9. JSON malformado continua recusado. O mobile candidato envia `{}`.
- `GET /v1/admin/account-deletion-requests`: somenteadmin; retorna pendências e recibos, sem manifesto/lease/path de arquivos. `verifiedAt`, `needsRetry` e `needsMediaReview` são sinais operacionais. Status legado completed sem verificação aparece como in_review.
- `PATCH /v1/admin/account-deletion-requests/:id`: permite somente in_review. `completed` manual retorna409.
- `POST /v1/admin/account-deletion-requests/:id/execute` exige administrador e `{ "confirmation": "DELETE_ACCOUNT_AND_DATA" }`. Com a flag desativada, retorna HTTP 409 e uma mensagem de que o pedido não foi alterado. O operador não pode executar o próprio pedido. Mídia compartilhada ou ambígua e execução concorrente também retornam 409. Falha operacional retorna 503 e preserva o pedido. A conclusão retorna `completed` e `verifiedAt` após verificar as pós-condições.

## O que a execução faz

1. Obtém lease durável por pedido (5min), bloqueia o perfil e congela o inventário antes dos efeitos irreversíveis.
2. Registra IDs mínimos de perfil/advogados e chaves de mídia. Captura URLs atuais/histórico rastreado e arquivos atribuídos por owner/owner_id no Storage. Só remove objetos locais do bucket/path do uploader conhecido; outros buckets, caminhos ambíguos ou uso compartilhado exigem revisão.
3. Bane o usuário no Auth, apaga dados relacionados e identificadores derivados, remove mídias próprias, remove Auth e domínio. Cada operação é repetível; só `user_not_found`/404 específico é tratado como ausência no Auth.
4. Verifica independentemente no banco a ausência de perfil, Auth, dados associados, chaves de eventos e objetos do inventário/ownership. Depois limpa nome/e-mail/profile_id/manifesto do pedido e grava verificação. O pedido sobrevive ao perfil por FK SETNULL.

Retries reexecutam etapas idempotentes com o mesmo inventário. Não há transação única entre Auth/Storage/banco. Falhas não reconstroem PII apagada nem afirmam atomicidade. Lease vencido pode ser retomado; worker antigo não pode renovar/finalizar/liberar o lease do novo. Requisições aos provedores têm deadline20s; admin aguarda até60s e informa que o trabalho pode continuar no servidor.

Anonimato de oração significa ausência de vínculo no registro novo; a rotina não procura nome/e-mail dentro de texto livre para atribuir autoria. Oração sem vínculo e arquivos históricos sem ownership/referência identificável exigem tratamento separado, nunca exclusão por aproximação.

## Migration0018 e permissões

Arquivo canônico `src/db/migrations/0018_recoverable_account_deletion.sql`.

- Acrescenta estado/lease/verificação, muda FK do pedido para SETNULL e impõe CHECK de completed verdadeiro; NOT VALID conserva linhas legadas, que precisam revisão em vez de aprovação automática.
- Cria registry privado `profile_media_assets`, registra referências atuais e guarda histórico das atribuições futuras. Deduplica URL por SHA256 para não quebrar URLs externas longas no índice.
- Guards de perfil/parceiro e locks por chave de mídia impedem novas associações a objetos congelados. Mídia compartilhada já existente bloqueia a execução.
- RPCs de claim/heartbeat/freeze/complete e inventário de ownership são exclusivas de service_role. Registry/pedidos têm RLS e grants restritos. A migration define rotinas; **não invoca exclusão**.
- SQL foi executado em PostgreSQL embarcadoPGlite sobre schema mínimo representativo. Não equivale a aplicação no schema real, teste de todas as policies de produção ou prova de concorrência com conexões independentes.

## Ordem para a futura ativação

1. Revisar o diff e o inventário do ambiente correto: FKs, Auth, Storage, ownership, aliases de URL, órfãos anteriores, pedidos completed legados e regras de logs/backups. Não aplicar a migration sem verificar o schema real.
2. Em staging autorizado, aplicar0018 no diretório canônico; comprovar grants/RLS e os novos guards. A aplicação não pode remover usuários/objetos preexistentes.
3. Publicar API com `ACCOUNT_DELETION_ENABLED=false`; confirmar contrato do mobile atual e bloqueio do completed manual.
4. Publicar admin com execução explícita/erros visíveis. Escolher fixtures descartáveis cliente/advogado e mídia própria, com ownership confirmado; só então habilitar a flag no ambiente de teste.
5. Executar sucessos, falhas/retry, pós-condições negativas, duas conexões concorrentes, Storage real e revogação. Conferir origem/CDN/cache e ausência de impacto em outra conta.
6. Habilitar produção apenas depois dessas provas e do escopo de operação aprovado. Repetir smoke com conta controlada; não selecionar uma pessoa real para demonstrar limpeza.
7. Gerar próximo APK/AAB com a pequena correção do corpoJSON e testar pedido no Android instalado. Backend mantém compatibilidade com o APK existente.

SPEC025 (Usuários sem advogados) e banner local são candidatos separados. Esta branch parte do maincde452d e não inclui esses diffs. Consolidar explicitamente o conteúdo da release, sem promover banner silenciosamente ou declarar que SPEC025 já foi publicada.

## Operação CLI

`npm run account-deletion -- --help` mostra uso. O identificador é o **pedido**, não o perfil: `--request-id=<uuid>`. Dry-run padrão só lê e mostra resumo sem nome/e-mail/targetUUID/paths. `--profile-id` foi removido para impedir o executor antigo sem retomada.

Aplicação exige simultaneamente `--apply`, `ACCOUNT_DELETION_ENABLED=true` e `ACCOUNT_DELETION_CONFIRMATION=APPLY_ACCOUNT_DELETION`. Configurar secrets no ambiente correto sem colocá-los no terminal/chat/log. Não executar esses comandos contra contas reais como teste.

Se houver erro: manter o pedido, conferir status, aguardar worker ativo/lease e retomar o mesmo request-id. Mídia compartilhada ou origem incerta requer inventário/revisão, sem apagar bucket/prefixo inteiro. Um novo objeto atribuído durante execução deve impedir a conclusão pela pós-condição; investigar a policy/concorrência no staging antes de ativar. Nunca escrever statuscompleted/verified_at manualmente para contornar erro.

## Rollback e limites

Desabilitar a flag interrompe novas execuções; uma execução já iniciada pode continuar. Não restaurar a API antiga que permite completed manual ou o executor porprofile-id. Manter a migration/registry e corrigir para frente; não restaurar dados pessoais já apagados. A reversão de UI deve preservar erros visíveis e proibição de conclusão sem prova.

Logs/backups/provedores externos, arquivos órfãos anteriores sem vínculo e retenções legais específicas permanecem gates separados da auditoria Play. Os testes locais não autorizam afirmar exclusão universal de tudo que possa identificar alguém. Evidências na raiz: `harness-results/spec026-recoverable-deletion/`.
