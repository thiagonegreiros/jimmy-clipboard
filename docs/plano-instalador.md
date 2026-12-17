# Instalador AppImage: jimmy-clipboard

Objetivo: quem usa Ubuntu com GNOME 50 no Wayland baixa um arquivo `jimmy-clipboard_<versão>_amd64.AppImage`, dá dois cliques e instala o app inteiro (app, extensão do GNOME, ativação D-Bus e atalho no menu) sem clonar o repo nem compilar nada.

## Contexto (como é hoje)

- A instalação são dois scripts que compilam a partir do código. `scripts/install-app.sh` compila com Rust, Node e pnpm e instala o binário em `~/.local/bin/jimmy-clipboard`, mais `~/.local/share/dbus-1/services/io.github.thiagonegreiros.JimmyClipboard.service` com `Exec=` para esse binário. `scripts/install-extension.sh` copia `extension/` para `~/.local/share/gnome-shell/extensions/jimmy-clipboard@thiagonegreiros.github.io`, roda `glib-compile-schemas`, tira `<Super>v` de `org.gnome.shell.keybindings toggle-message-tray` e roda `gnome-extensions enable`.
- No Wayland, o GNOME só carrega uma extensão nova depois de sair e entrar na sessão.
- O app não tem janela principal. Ele tem as janelas `history` e `capture`, escondidas (`src-tauri/tauri.conf.json`), que aparecem pelo D-Bus: `ToggleHistory` e `OpenCapture` em `src-tauri/src/dbus.rs`.
- Instância única (`src-tauri/src/lib.rs`): o nome D-Bus é pedido sem substituição. Com `NameTaken`, o app imprime "jimmy-clipboard já está rodando" e sai com código 0.
- `bundle.targets` em `tauri.conf.json` é `["deb"]` e nunca foi gerado. O repo não tem Releases nem CI.
- Na máquina do autor: a FUSE 2 existe (`/usr/lib/x86_64-linux-gnu/libfuse.so.2`) e `~/Applications` existe.
- Não verificado: o bundle AppImage do Tauri 2 baixa o `linuxdeploy` na hora do build, então o primeiro build precisa de rede.

## Critérios de aceite

- **CA1:** dois cliques num AppImage ainda não instalado, numa sessão GNOME 50 Wayland, abrem a janela "Bem-vindo ao Jimmy Clipboard". Ela lista o que vai ser feito:
  - copiar o app para `~/Applications/jimmy-clipboard.AppImage`;
  - instalar a extensão do GNOME;
  - registrar a ativação D-Bus;
  - criar "Jimmy Clipboard" no menu;
  - tirar o `Super+V` da bandeja de notificações, mostrando o valor atual do atalho;
  - avisar que é preciso sair e entrar na sessão.

  Tem um botão "Instalar".
- **CA2:** "Instalar" faz o seguinte e mostra o resultado de cada passo:
  - copia o AppImage em execução para `~/Applications/jimmy-clipboard.AppImage`, com permissão de execução;
  - grava a extensão (com o schema já compilado) em `~/.local/share/gnome-shell/extensions/jimmy-clipboard@thiagonegreiros.github.io/`;
  - grava a ativação D-Bus com `Exec=` para a cópia em `~/Applications`;
  - grava `~/.local/share/applications/jimmy-clipboard.desktop`;
  - põe o UUID em `org.gnome.shell enabled-extensions`;
  - tira `<Super>v` de `toggle-message-tray`, guardando o valor anterior em `~/.local/share/jimmy-clipboard/install.json`.

  No fim, a janela diz "Pronto. Saia e entre de novo na sessão para ativar a extensão" e tem um botão "Sair da sessão", que roda `gnome-session-quit --logout` (o próprio GNOME pede a confirmação).
- **CA3:** depois de sair e entrar, copiar algo, apertar `Super+V` e apertar `Shift+Super+S` funcionam. O processo do app é a cópia em `~/Applications`. Isso continua valendo depois de apagar o arquivo baixado.
- **CA4:** "Jimmy Clipboard" no menu abre o histórico. Se o app já está rodando, o histórico abre na instância que está rodando e o processo novo sai com código 0. Nunca ficam duas instâncias.
- **CA5:** rodar um AppImage da mesma versão já instalada, de qualquer pasta, não mostra a janela de boas-vindas e se comporta como o CA4.
- **CA6:** rodar um AppImage de versão diferente da instalada mostra a janela de boas-vindas com "Atualizar" e as duas versões ("instalada 0.1.0 → nova 0.2.0"). "Atualizar" faz o CA2 por cima: substitui a cópia e a extensão e encerra a instância antiga que estiver rodando. O aviso de sair e entrar só aparece se os arquivos da extensão mudaram.
- **CA7:** pelo terminal, `jimmy-clipboard.AppImage --install` faz o CA2 sem janela, imprimindo cada passo. `--uninstall` faz o seguinte:
  - remove a extensão (e o UUID de `enabled-extensions`), a ativação D-Bus, o `.desktop` e `~/Applications/jimmy-clipboard.AppImage`;
  - devolve `toggle-message-tray` ao valor guardado no `install.json`;
  - encerra a instância que estiver rodando;
  - mantém `~/.local/share/jimmy-clipboard` e imprime "Seu histórico continua em ~/.local/share/jimmy-clipboard; apague a pasta se não quiser mais";
  - nunca toca nos prints em `<Imagens>/Screenshots`.

  As duas opções saem com 0 em sucesso e 1 em falha, com a mensagem do passo que falhou.
- **CA8:** fora de uma sessão GNOME no Wayland com GNOME Shell 50, a janela de boas-vindas explica que o app é feito para GNOME 50 no Wayland e mostra a sessão detectada. O "Instalar" fica desabilitado. `--install` sai com 1 e a mesma mensagem.
- **CA9:** fora de um AppImage (`pnpm tauri dev`, ou o binário dos scripts), a janela de boas-vindas nunca aparece, e `scripts/install-app.sh` e `scripts/install-extension.sh` continuam funcionando.
- **CA10:** `scripts/build-appimage.sh` gera o AppImage e imprime o caminho do arquivo e o comando `gh release create v<versão> <arquivo> ...`, sem rodá-lo. O README tem uma seção "Instalar pelo AppImage", com o download pela página de Releases, os dois cliques, a necessidade da FUSE 2 (`sudo apt install libfuse2t64`), o `--uninstall` e o aviso de sair e entrar.
- **CA11:** `pnpm build`, `cargo test`, `cargo clippy --all-targets` (0 avisos) e `scripts/build-appimage.sh` passam.

## Fora do escopo

- `.deb`, Flatpak, AppImageUpdate e atualização automática.
- GitHub Actions/CI e a publicação da release em si: o plano deixa o comando pronto, e quem publica é o usuário.
- Ícone próprio: o app continua com o ícone padrão do Tauri, que fica para outra tarefa.
- Botão de desinstalar na janela: a desinstalação é só pelo `--uninstall`.
- Remover o binário antigo em `~/.local/bin/jimmy-clipboard`, que o `install-app.sh` instalou: o instalador não apaga, só avisa na tela de resultado que ele deixou de ser usado.
- Outros desktops (KDE, Sway, X11) e outras versões do GNOME.

## Decisões

- **D1:** o formato do instalador é um AppImage. Motivo: um arquivo só, sem `sudo`. Fonte: usuário.
- **D2:** a configuração por usuário acontece numa janela de boas-vindas na primeira execução, com `--install`/`--uninstall` no terminal também. Motivo: com dois cliques não há terminal, e mudar o `Super+V` merece aviso antes. Fonte: usuário (janela); assumida (flags, recomendadas e não vetadas).
- **D3:** a cópia instalada fica em `~/Applications/jimmy-clipboard.AppImage`, e tudo aponta para ela. Motivo: a ativação D-Bus guarda o caminho exato, e o download pode ser apagado. Fonte: usuário.
- **D4:** o app aparece no menu como "Jimmy Clipboard" e abre o histórico. Fonte: usuário.
- **D5:** a desinstalação mantém o histórico e diz onde ele está. Motivo: apagar dado é o único passo sem volta. Fonte: usuário.
- **D6:** `scripts/build-appimage.sh` roda local e a release é publicada à mão, com o comando `gh` pronto. O AppImage é compilado no Ubuntu 26.04, então exige glibc dele ou mais nova, o que bate com o alvo do GNOME 50. Fonte: usuário.
- **D7:** a segunda instância, ao receber `NameTaken`, chama `ToggleHistory` na instância que está rodando (abrindo o histórico se estiver escondido) e então sai com 0. Isso muda o CA12 do MVP, que só saía. Motivo: o atalho do menu precisa funcionar com o app de pé. Fonte: assumida.
- **D8:** o modo boas-vindas é decidido antes de pedir o nome D-Bus. Ele não pede o nome e só abre a janela `welcome`. Motivo: senão, com uma versão antiga rodando, o AppImage novo cairia no "já está rodando". Fonte: assumida.
- **D9:** a janela de boas-vindas aparece só quando o processo é um AppImage (variável `APPIMAGE` definida) e, além disso, não há instalação registrada em `install.json` ou a versão registrada é diferente da que está rodando. Fonte: assumida.
- **D10:** a extensão vai embutida no binário (os arquivos de `extension/` mais o `gschemas.compiled`, gerado no build pelo `build.rs`). Motivo: o instalador não depende de `glib-compile-schemas` na máquina de quem instala. Fonte: assumida.
- **D11:** a instância antiga é encerrada assim: o instalador descobre o PID do dono atual do nome D-Bus (`GetConnectionUnixProcessID`) e manda SIGTERM. Motivo: funciona também com a 0.1.0, que não tem um método de saída. Fonte: assumida.
- **D12:** a ativação D-Bus que os scripts gravaram é sobrescrita (é o mesmo arquivo). Fonte: assumida.
- **D13:** o caminho da home é lido de `HOME` e os de dados de `XDG_DATA_HOME`, com os padrões do XDG. Motivo: os testes e a prova precisam rodar com uma home temporária. Fonte: assumida.

## Onde muda

Repo `thiagonegreiros/jimmy-clipboard`, branch `main`, base `e31bb49`.
- `src-tauri/src/install.rs` (novo), `src-tauri/build.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/main.rs`, `src-tauri/src/dbus.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/windows.rs`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`
- `src/welcome/` (novo), `src/main.tsx`, `src/api.ts`
- `scripts/build-appimage.sh` (novo), `README.md`

## Unidades de trabalho

- **U1, núcleo do instalador** (`src-tauri/src/install.rs`, `src-tauri/build.rs`). Entrega os CAs 2, 6, 7 e 8:
  - os caminhos, conforme a D13;
  - `status()`: não instalado, instalado na mesma versão, instalado em outra versão, ou sessão incompatível com o motivo;
  - `install()` e `uninstall()`, que devolvem a lista de passos com o resultado de cada um;
  - funções puras para tirar e devolver `<Super>v` numa lista de atalhos e para o `.desktop` e o `.service` gerados;
  - a extensão embutida (D10) e o encerramento da instância antiga (D11).

  Testes unitários com uma home temporária: instalar cria todos os arquivos, desinstalar remove e mantém `~/.local/share/jimmy-clipboard`, a ida e volta do `Super+V` devolve a lista original e reinstalar não duplica o UUID. O `gsettings` é chamado por trás de uma função que os testes substituem. Checks: `cargo test`, `cargo clippy --all-targets`. Não depende de outra unidade.
- **U2, modos do app** (`src-tauri/src/lib.rs`, `main.rs`, `dbus.rs`, `commands.rs`, `windows.rs`, `tauri.conf.json`, `capabilities/default.json`). Entrega os CAs 4, 5, 8 e 9:
  - `--install` e `--uninstall` tratados antes de subir o Tauri;
  - o modo boas-vindas (D8, D9), com a janela `welcome` escondida no `tauri.conf.json` e mostrada só nesse modo;
  - a segunda instância (D7);
  - os comandos `install_status`, `run_install` e `logout`;
  - `bundle.targets` com `appimage`.

  Checks: `cargo test`, `cargo clippy --all-targets`, `pnpm tauri build --no-bundle`. Depende de U1.
- **U3, tela de boas-vindas** (`src/welcome/`, `src/main.tsx`, `src/api.ts`). Entrega os CAs 1, 2, 6 e 8: a lista de passos, o valor atual do `Super+V`, "Instalar" ou "Atualizar" com as versões, o resultado por passo, "Sair da sessão" e o bloqueio fora do GNOME 50 Wayland. Visual escuro igual ao do histórico (`src/history/History.css`). Check: `pnpm build`. Depende do contrato de comandos da U2, que fica em `src/api.ts`.
- **U4, empacotamento e docs** (`scripts/build-appimage.sh`, `README.md`). Entrega o CA10. Check: `scripts/build-appimage.sh` gera o arquivo. Depende de U2, por causa do `bundle.targets`.

## Cenários de teste

Todos rodam na sessão GNOME isolada de `docs/evidencias/harness/sessao.sh`, com `HOME` apontando para um diretório temporário (D13), e com o AppImage gerado por `scripts/build-appimage.sh` copiado para `<home>/Downloads`.

- **CN1** (CA1, CA2): home sem instalação. Rodar `<home>/Downloads/jimmy-clipboard_0.1.0_amd64.AppImage`. A janela de boas-vindas aparece com os passos e o atalho atual da bandeja, `['<Super>v', '<Super>m']`. Clicar "Instalar". Conferir:
  - `~/Applications/jimmy-clipboard.AppImage` executável;
  - a extensão com `schemas/gschemas.compiled`;
  - o `.service` com `Exec=<home>/Applications/jimmy-clipboard.AppImage`;
  - o `.desktop`;
  - `enabled-extensions` com o UUID;
  - `toggle-message-tray` igual a `['<Super>m']`;
  - o `install.json` com o valor anterior;
  - a mensagem de sair e entrar e o botão "Sair da sessão".

  Evidência: print e as saídas.
- **CN2** (CA3): depois do CN1, reiniciar a sessão isolada (o equivalente a sair e entrar) e apagar o arquivo de `Downloads`. Copiar um texto, `Super+V`, `Shift+Super+S`. O item vai para o banco e as janelas abrem. `/proc/<pid>/environ` do app tem `APPIMAGE=<home>/Applications/jimmy-clipboard.AppImage`.
- **CN3** (CA4): com o app rodando e o histórico escondido, rodar o `Exec` do `.desktop`. O histórico abre, o processo novo sai com 0 e continua um processo só do app.
- **CN4** (CA5): rodar de novo uma cópia da mesma versão de outra pasta. A janela de boas-vindas não aparece e o histórico abre.
- **CN5** (CA6): gerar uma 0.1.1 (versão trocada só no build de teste) e rodá-la. A janela mostra "Atualizar" e "0.1.0 → 0.1.1". Depois de atualizar, a cópia em `~/Applications` é a 0.1.1, a instância antiga foi encerrada e o próximo `Super+V` sobe a nova.
- **CN6** (CA7): `--install` numa home limpa dá o mesmo resultado do CN1, com código 0. Depois, `--uninstall` remove os artifacts e devolve `toggle-message-tray` para `['<Super>v', '<Super>m']`. O histórico continua em `~/.local/share/jimmy-clipboard`, um PNG em `<Imagens>/Screenshots` continua lá, a mensagem aparece e o código é 0.
- **CN7** (CA8): rodar o AppImage com `XDG_CURRENT_DESKTOP=KDE`. A janela explica e o "Instalar" fica desabilitado. `--install` sai com 1 e a mesma mensagem.
- **CN8** (CA9): rodar `src-tauri/target/release/jimmy-clipboard`, fora de um AppImage, numa home sem instalação. A janela de boas-vindas não aparece e o app sobe como hoje.
- **CN9** (CA2, D12): numa home com a instalação antiga dos scripts (binário em `~/.local/bin` e `.service` apontando para ele), instalar pelo AppImage. O `.service` passa a apontar para `~/Applications` e a tela de resultado avisa que `~/.local/bin/jimmy-clipboard` deixou de ser usado.

## Em aberto

Nada pendente.
