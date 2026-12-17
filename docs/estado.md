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

## Instalador AppImage (plano-instalador.md, /executar)
- Ponto de partida: `main` em `e31bb49`, igual a `origin/main`; só `docs/plano-instalador.md` novo.
- Baseline: `pnpm build` ok; `cargo test` 9 passed; clippy 0 avisos; `pnpm tauri build --bundles appimage` (ainda sem o script) gera `jimmy-clipboard_0.1.0_amd64.AppImage` (85 MB), baixando AppRun, linuxdeploy e o plugin de AppImage do GitHub na primeira vez (o fato não verificado do plano, agora confirmado).
- Ordem: contrato (`src/api.ts`) → U1 (lead) → U2 (lead) → U4 (lead); U3 (subagente) em paralelo, a partir do contrato.
- **U1 núcleo** (lead): `src-tauri/src/install.rs` e `build.rs` (schema compilado no build, extensão e ícone embutidos). 12 testes novos (home temporária e GSettings falso): instalar cria tudo; reinstalar não duplica o UUID e mantém o atalho original; instalar a partir da própria cópia não copia por cima; desinstalar remove, devolve a bandeja e mantém o histórico; o `.service` dos scripts é mantido na desinstalação e sobrescrito na instalação, com aviso do binário antigo; passo que falha para a sequência; `needs_welcome`; `status`; sessão suportada.
- **U2 modos** (lead): `lib.rs` com `--install`/`--uninstall`, modo boas-vindas (sem nome D-Bus), daemon e segunda instância (`ToggleHistory` na que está rodando). As três janelas passaram a ter `create: false`, e cada modo cria as suas (senão o modo boas-vindas subiria também o histórico e o editor). No daemon aberto pelo menu (AppImage sem `DBUS_STARTER_ADDRESS`), o histórico abre ao subir. `bundle.targets` = `["appimage"]`.
- **U3 boas-vindas** (subagente): aceita, com 1 ajuste do lead: antes de **Atualizar**, o aviso de sair e entrar ficou condicional (CA6).
- **U4 empacotamento** (lead): `scripts/build-appimage.sh` e a seção "Instalar pelo AppImage" no README.
- Checks finais: `pnpm build` ok; `cargo test` 21 passed; clippy 0 avisos; `scripts/build-appimage.sh` gerou `jimmy-clipboard_0.1.0_amd64.AppImage` (86 MB) e imprimiu o `gh release create`.
- Para a /provar: a sessão isolada do harness não define `XDG_CURRENT_DESKTOP` nem `XDG_SESSION_TYPE`; os cenários precisam exportar `ubuntu:GNOME` e `wayland`, além de `HOME` temporário (D13).

## Prova do instalador (/provar, 2026-12-17)
- Sessão isolada própria em `docs/evidencias/instalador/sessao.sh` (HOME temporário e XDG_DATA_HOME explícito: o dbus-daemon ignora `$HOME`). Roteiro em `docs/evidencias/instalador/roteiro.md`.
- APROVADOS 9 (CN1, CN3–CN9 e CA10; CN8 sem o `install-app.sh`) · REPROVADOS 1 (CN2/CA3) · NÃO EXECUTADOS: CA11 (gate) e o `install-app.sh` (faz `pkill -x`).
- Reprovado CN2/CA3: a primeira chamada D-Bus que ativa o app (o `AddText` da primeira cópia) chega antes do `app.manage(AppState)` em `run_daemon` (o nome é pedido antes do `manage`), e um handler entra em panic com `state() called before manage()`. A cópia se perde, e às vezes o processo fica ~30 s pendurado, dono do nome. Já existia em `e31bb49` (visto no binário antigo também).
- Ressalvas: o menu com o histórico aberto fecha o histórico (toggle) e imprime "abri"; texto "Atualizar de X para Y" no lugar de "instalada X → nova Y"; `previousMessageTray: null` para quem veio dos scripts (o uninstall não devolve o Super+V); a tela de resultado rola e esconde o "Pronto".

## Correção do CN2 (/executar, 2026-12-17)
- Baseline: `cargo test` 21 passed; clippy 0 avisos.
- **C-CN2** (lead): em `run_daemon` (`src-tauri/src/lib.rs`), a conexão sobe só com o objeto (`serve_at`, sem `.name()`), o `app.manage(AppState)` vem em seguida, e só então o nome é pedido com `request_name_with_flags(NAME, DoNotQueue)`. `Exists`/`InQueue` → `hand_over_to_running()`, como era o `NameTaken`. O `exit_on_name_lost` é ligado depois de ganhar o nome. Sem teste unitário: precisa de barramento e da ativação; fica para a /provar (CN2 e os cenários de ativação: CN3, CN4, CN5).
- Checks: `pnpm build` ok; `cargo test` 21 passed; clippy 0 avisos; `scripts/build-appimage.sh` gerou o AppImage (sha256 `e090be40…`).

## Nova prova da correção (/provar, 2026-12-17)
- Roteiro em `docs/evidencias/instalador/reprova/roteiro.md`. APROVADOS: CN2 (6/6 ativações pela cópia), ativação por Super+V e Shift+Super+S, CN5 · REPROVADOS: CN3, CN4 (regressão).
- Regressão: no zbus 5.19, `request_name_with_flags` com o nome ocupado devolve `Err(zbus::Error::NameTaken)` (`connection/mod.rs:704`), não `Ok(Exists)`. O `?` no `run_daemon` faz a segunda instância cair com "name already taken on the bus" (código 134), sem abrir o histórico na que está rodando. Falta tratar `Err(zbus::Error::NameTaken)` com `hand_over_to_running()`.

## Correção da regressão do CN3/CN4 (/executar, 2026-12-17)
- Baseline: `cargo test` 21 passed; clippy 0 avisos.
- **C-CN3** (lead): no `run_daemon`, o resultado do `request_name_with_flags` é tratado sem `?`: `Err(zbus::Error::NameTaken)` (o que o zbus 5.19 devolve com o nome ocupado) e `Ok(Exists | InQueue)` → `hand_over_to_running()`; outro erro continua falhando o setup.
- Checks: `pnpm build` ok; `cargo test` 21 passed; clippy 0 avisos; `scripts/build-appimage.sh` ok (sha256 `ad7dfb1f…`).

## Nova prova depois do NameTaken (/provar, 2026-12-17)
- Roteiro em `docs/evidencias/instalador/reprova2/roteiro.md`. APROVADOS 4 (CN2, CN3, CN4, CN5) · REPROVADOS 0. Somando a primeira prova, só ficam de fora o `install-app.sh` (por causa do `pkill -x`) e o CA11 (gate).
