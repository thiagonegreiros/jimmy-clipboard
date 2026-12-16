# Estado da execução: plano-mvp.md

## Ponto de partida
- Repo `thiagonegreiros/jimmy-clipboard` vazio (sem commits), clonado em ~/repos/person/jimmy-clipboard, branch `main`.
- Scaffold `create-tauri-app@4.7.5` (react-ts, pnpm), Tauri 2.
- Dependências adicionadas pelo lead: zbus 5 (tokio), rusqlite (bundled), sha2, tokio (time).

## Baseline (antes de qualquer código da tarefa)
- `cargo build`: ok. `cargo clippy`: ok, 0 avisos. `cargo test`: ok, 0 testes.
- `pnpm build`: falha só porque o lead apagou `src/assets/react.svg` do template (App.tsx sai no U4/U5).

## Ordem e responsáveis
- Contrato do frontend (`src/api.ts`, `src/main.tsx`): lead.
- U1 extensão: subagente. U4 histórico e U5 editor: subagentes, em paralelo (caminhos separados).
- U2 db, U3 D-Bus/comandos, U6 instalação/docs: lead.

## Unidades
- **Contrato** (`src/api.ts`, `src/main.tsx`): lead. Acréscimo fora do plano: `pending_capture`, para não perder o print quando o app sobe pela ativação D-Bus.
- **U2 db** (lead): `src-tauri/src/db.rs`, 7 testes (dedupe, imagem única, poda 300 com fixados e arquivos, limite exato, LIKE escapado, preview, clear/delete).
- **U3 D-Bus/comandos** (lead): `dbus.rs`, `windows.rs`, `commands.rs`, `lib.rs`, `tauri.conf.json`, capability. 2 testes (caminho de captura, PNG). Plugin opener removido. `glib` direto (já estava na árvore) para a data local do arquivo salvo.
- **U1 extensão** (subagente): aceita com 2 correções do lead: teclado virtual criado uma vez só (antes, um dispositivo novo por colagem) e PNG parcial apagado quando o print falha.
- **U4 histórico** (subagente): aceita sem correção. Delete remove com busca vazia; com busca, Shift/Ctrl+Delete. Janela `transparent: true` para os cantos.
- **U5 editor** (subagente): aceita sem correção. Anotações presas à tela congelada; desfazer só anotações; texto de uma linha.
- **U6 instalação/docs** (lead): `scripts/install-app.sh`, `scripts/install-extension.sh`, README, LICENSE.

## Checks finais
- `pnpm build`: ok. `cargo test`: 9 passed. `cargo clippy --all-targets`: 0 avisos. `pnpm tauri build --no-bundle`: ok.

## Fora / pendente
- Nada rodou em tela: extensão não instalada, app não iniciado. Cenários de teste do plano não foram executados.
- Geometria do editor (`src/capture/geometry.ts`) sem teste: o projeto não tem runner JS.

## Prova (/provar, 2026-12-16)
- Sessão GNOME 50 headless isolada, commit `0abdbe0`. Roteiro em `docs/evidencias/roteiro.md`.
- APROVADOS 13 · REPROVADOS 2 · NÃO EXECUTADOS 1 (CA13, gate da /executar).
- Reprovado CN6/CA9: a ferramenta Texto do editor não abre o campo (o foco volta ao canvas no pointerdown).
- Reprovado CN9/CA12: a segunda instância toma o nome D-Bus da primeira em vez de sair; a primeira fica órfã.

## Correções (plano-correcoes.md, /executar)
- Baseline em `0abdbe0`: `pnpm build` ok, `cargo test` 9 passed, clippy 0 avisos.
- **C1** (lead): `preventDefault()` no pointerdown que abre o campo de texto (`src/capture/Capture.tsx`).
- **C2** (lead): builder do zbus com `allow_name_replacements(false)` e `replace_existing_names(false)`; o padrão do zbus 5.19 é `AllowReplacement | ReplaceExisting | DoNotQueue`, que deixava a segunda instância tomar o nome. Task `exit_on_name_lost` encerra o app no `NameLost`. Sem teste unitário: exige barramento e display; fica para a /provar (CN9).
- Checks finais: `pnpm build` ok, `cargo test` 9 passed, clippy 0 avisos, `pnpm tauri build --no-bundle` ok.
- Prova das correções: `docs/evidencias/correcoes/roteiro.md`. APROVADOS 4 · REPROVADOS 0 · NÃO EXECUTADOS 2 (CF3 sem caminho de usuário; CF4 é gate).

## Salvar e copiar o caminho (sem plano escrito, 2026-12-16)
- `finish_capture` ganhou `save_path` (salva e põe o caminho absoluto no clipboard); botão de corrente e `Ctrl+Shift+C` no editor.
- Checks: `pnpm build` ok, `cargo test` 9 passed, clippy 0 avisos, release ok.
- Prova: `docs/evidencias/caminho/roteiro.md`. APROVADOS 6 · REPROVADOS 0 · NÃO EXECUTADOS 0.
