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
