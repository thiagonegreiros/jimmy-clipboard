# Prova do instalador AppImage (plano-instalador.md), 2026-12-17

Checkout: `main` em `e31bb49` + mudanças não commitadas da /executar do instalador.
AppImage: `jimmy-clipboard_0.1.0_amd64.AppImage` gerado por `scripts/build-appimage.sh` (sha256 `dac9f032…`).
Para o CN5, uma 0.1.1 gerada numa cópia do repo no scratch, com só a versão trocada em `Cargo.toml` e `tauri.conf.json` (sha256 `0cbb1220…`).

Ambiente: `instalador/sessao.sh`, um GNOME Shell 50.1 headless isolado com `HOME` temporário,
`XDG_CURRENT_DESKTOP=ubuntu:GNOME`, `XDG_SESSION_TYPE=wayland` e barramento D-Bus próprio.
Vem sem a extensão do app e sem a ativação D-Bus: quem instala é o AppImage. Para sair e entrar, a sessão é
derrubada e sobe de novo com `--manter`. O teclado e o mouse são virtuais (`../harness/input.sh`), e o app de
teste GTK é `../harness/alvo.js`.

**Armadilha do harness:** o `dbus-daemon` acha a home pelo `getpwuid`, não pelo `$HOME`. Sem `XDG_DATA_HOME`
explícito, ele lia o `.service` real do usuário. A primeira rodada do CN2 ativou `~/.local/bin/jimmy-clipboard`
e foi descartada. O `sessao.sh` e o `env.sh` já exportam `XDG_DATA_HOME`, `XDG_CONFIG_HOME` e `XDG_CACHE_HOME`.

| CN | CA | Resultado | Evidência | Observado |
|---|---|---|---|---|
| CN1 | CA1, CA2 | aprovado (com ressalvas) | 01-cn1-boas-vindas.png, 02-cn1-resultado.png, 02-cn1-arquivos.txt, 03-cn1-sair-da-sessao.png | Janela com os 5 passos e o atalho atual "Super+V, Super+M". Depois de Instalar: cópia 755 com o mesmo sha; extensão com `gschemas.compiled`; `.service` e `.desktop` apontando para `~/Applications`; UUID em `enabled-extensions`; bandeja `['<Super>m']`; `install.json` com o valor anterior; "Pronto. Saia e entre…" e "Sair da sessão", que roda `gnome-session-quit --logout` (na sessão isolada não há SessionManager: falha no log, sem aviso na tela) |
| CN2 | CA3 | **reprovado** | 04-cn2.txt, 04-cn2-super-v.png, 04-cn2-panic-shell.log | Depois de sair e entrar, com o download apagado, a **primeira cópia ativa o app e ele cai**: `state() called before manage() for jimmy_clipboard_lib::AppState` (thread tokio, `tauri-2.13.1/src/lib.rs:763`). A cópia se perde ("Nada copiado ainda" com o texto selecionado no alvo). Aconteceu 3 de 3 vezes com o app parado, 2 no AppImage e 1 no binário antigo. Uma vez o processo ficou ~30 s vivo e dono do nome, e as cópias desse intervalo deram timeout no `AddText`. Com o app de pé, as cópias entram; `Super+V` e `Shift+Super+S` abrem; o processo é a cópia de `~/Applications` com `APPIMAGE` certo |
| CN3 | CA4 | aprovado (com ressalva) | 07-cn3-menu.txt, 07-cn3-menu.png | `Exec` do `.desktop` com o histórico escondido: o histórico abre, o novo sai com 0 em ~2 s, e o dono do nome continua o mesmo PID. Com o histórico já aberto, o mesmo comando **fecha** (é `ToggleHistory`) e ainda imprime "abri o histórico nele" |
| CN4 | CA5 | aprovado | 08-cn4-outra-copia.txt, 08-cn4-outra-copia.png | Cópia 0.1.0 em `~/outra-pasta`: sem boas-vindas, o histórico abre, sai com 0 e o processo continua um só |
| CN5 | CA6 | aprovado (com ressalva) | 09-cn5-atualizar.png, 10-cn5-resultado.png, 10-cn5.txt | "Atualizar de 0.1.0 para 0.1.1" e o botão "Atualizar" (o CA pede o texto "instalada 0.1.0 → nova 0.1.1"). Depois: `~/Applications` com o sha da 0.1.1, `install.json` 0.1.1 com o atalho original guardado, PID 3597332 (0.1.0) encerrado, extensão "sem mudanças", e "Pronto. Já pode usar…" sem pedir para sair e entrar. O próximo `Super+V` sobe a 0.1.1 |
| CN6 | CA7 | aprovado | 12-cn6.txt | `--install` imprime os 8 passos e sai com 0, com os mesmos arquivos do CN1. `--uninstall` com o app rodando: encerra o PID, remove a extensão, o UUID, o `.service`, o `.desktop`, o ícone, a cópia e o `install.json`; a bandeja volta a `['<Super>v', '<Super>m']`; o `history.db` e o PNG em `Pictures/Screenshots` ficam; imprime a mensagem do histórico; código 0 |
| CN7 | CA8 | aprovado | 11-cn7-kde.png, 11-cn7.txt | Com `XDG_CURRENT_DESKTOP=KDE`: "Sessão detectada: KDE (wayland), GNOME Shell 50.1. O Jimmy Clipboard é feito para GNOME 50 no Wayland." e "Instalar" desabilitado (clicar não muda nada). `--install` sai com 1 e a mesma mensagem, sem tocar em nada |
| CN8 | CA9 | aprovado (parcial) | 13-cn8.txt, 13-cn8-super-v.png | `target/release/jimmy-clipboard` sem `APPIMAGE`: sem janelas ao subir, dono do nome. `install-extension.sh` funciona (código 0, schema compilado, bandeja `['<Super>m']`); depois de sair e entrar e de `gnome-extensions enable`, a cópia entra no histórico e o `Super+V` abre. **`install-app.sh` não executado**: ele termina em `pkill -x jimmy-clipboard`, que mataria pelo nome a instância real do usuário. O script não mudou desde `e31bb49` |
| CN9 | CA2, D12 | aprovado (com ressalva) | 14-cn9.txt, 14-cn9-boas-vindas.png, 15-cn9-resultado.png | Home com o binário em `~/.local/bin`, o `.service` apontando para ele e o `install-extension.sh` rodado. Depois de Instalar, o `.service` aponta para `~/Applications`, e a tela avisa que o binário antigo deixou de ser usado. Ressalva: `previousMessageTray: null`, porque o script já tinha tirado o `Super+V`, então o `--uninstall` não devolve o `Super+V` à bandeja de quem veio dos scripts |
| — | CA10 | aprovado | README.md, este AppImage | A seção "Instalar pelo AppImage" tem Releases, dois cliques, FUSE 2 (`libfuse2t64`), `--uninstall` e o aviso de sair e entrar. O AppImage da prova saiu do script; a saída com o `gh release create` está no estado.md (rodada da /executar) |
| — | CA11 | não executado | — | É gate da /executar (verde lá: pnpm build, 21 testes, clippy 0, build-appimage) |

## Observações que não são defeito do plano
- Em CN1 e CN9, o primeiro clique em "Instalar" só ativou a janela e o segundo instalou; em CN5, um clique bastou. Pode ser do mouse virtual com uma janela aberta sem token de ativação; não deu para provar no ambiente real.
- Na tela de resultado com o aviso do binário antigo (CN9), a lista rola até o fim e "Pronto. …" fica escondido sob a barra de título. No CN1, a frase aparece cortada no topo. A janela de 560×540 não cabe o resultado inteiro.
- Uma vez o `Escape` não fechou o histórico, logo depois de uma ativação; não se repetiu.

## Scripts
- `sessao.sh <dir> [--manter]`, `env.sh <dir>`: sessão isolada do instalador.
- `cn2-depois-de-entrar.sh <dir>`: CN2 (depois do CN1 e da sessão reiniciada com `--manter`).
- `cn6-terminal.sh <dir> <AppImage>`: CN6 numa sessão nova.
