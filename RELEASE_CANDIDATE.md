# Candidato integrado — 2026-11-16 / back

Branch local: release/rc-20261116. Escopo e aceite: SPEC-027 na governança central.

Integração: SPEC-025 (lista de usuários sem role lawyer), SPEC-026 (exclusão recuperável/verificada, UI de execução e corpo JSON mobile) e banner aprovado c1bbb8d. Cada ambiente contém apenas as partes aplicáveis. Mobile preserva 8cd274c, incluindo Auth/fonte vc9 que ainda não está na main remota. Checkouts originais preservados.

Dependências e configurações de release permanecem nas bases. Não houve envio de email, publicação em produção, push ou build EAS. Builds Node e Vite são locais; dist do admin aponta para API de teste em loopback e não é artefato de produção.

Migration 0018 está aplicada somente ao staging e é idêntica ao fonte consolidado. A flag ACCOUNT_DELETION_ENABLED permanece false por padrão. Ativação operacional em produção requer revisão do schema, rollout e autorização específica. Não operar exclusões reais a partir deste candidato.

Evidências centrais: harness-results/rc-20261116/REPORT.md e CLI_AUDIT.md. Validação Android do candidato, assinatura/AAB/Play, URL canônica, segurança/retenção de produção e dados históricos seguem gates separados.
