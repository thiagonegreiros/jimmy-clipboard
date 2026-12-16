# jimmy-clipboard

Histórico do clipboard e print com anotação para o GNOME no Wayland.

- **`Super+V`** abre o histórico do que você copiou (texto e imagem), no estilo do Win+V do Windows. Dá para buscar, fixar, remover e colar direto no app em que você estava.
- **`Shift+Super+S`** congela a tela para você selecionar uma área. Na área selecionada dá para desenhar retângulo, seta, caneta, marca-texto, texto e pixelizar. Depois, copie o resultado (`Enter`), salve em `~/Pictures/Screenshots` (`Ctrl+S`) ou salve e copie o caminho completo do arquivo (`Ctrl+Shift+C`).

Tudo fica na máquina, em `~/.local/share/jimmy-clipboard` (SQLite e PNGs). O histórico guarda até 300 itens não fixados e ignora o que gerenciadores de senha marcam como segredo.

## Como funciona

No Wayland do GNOME, um app comum não lê o clipboard em segundo plano, não registra atalho global e não escolhe onde a janela aparece. Por isso o projeto tem duas partes, que conversam por D-Bus:

- `extension/`: a extensão do GNOME Shell, que observa o clipboard, registra os atalhos, tira o print e cola.
- `src-tauri/` e `src/`: o app Tauri 2 (Rust + React), que guarda o histórico e mostra as janelas. Ele sobe sozinho por ativação D-Bus na primeira vez que a extensão o chama.

O contrato D-Bus e as decisões estão em [`docs/plano-mvp.md`](docs/plano-mvp.md).

## Requisitos

- GNOME Shell 50 no Wayland (testado no Ubuntu 26.04)
- Rust, Node 24 e pnpm
- As bibliotecas de desenvolvimento do Tauri: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libsoup-3.0-dev`

## Instalação

```sh
./scripts/install-app.sh        # compila e registra a ativação D-Bus
./scripts/install-extension.sh  # instala a extensão e libera o Super+V
```

`Super+V` abre a bandeja de notificações do GNOME. O script tira essa tecla da bandeja (o `Super+M` continua funcionando) e mostra o comando para desfazer.

O GNOME no Wayland só carrega uma extensão nova depois que você sai e entra de novo na sessão. Na volta, rode `gnome-extensions enable jimmy-clipboard@thiagonegreiros.github.io`.

## Desenvolvimento

```sh
pnpm install
pnpm tauri dev
```

Com o `tauri dev` rodando, ele fica com o nome D-Bus e a extensão passa a falar com ele. Se o app instalado estiver rodando, encerre-o antes (`pkill -x jimmy-clipboard`).

Para chamar o app sem a extensão:

```sh
gdbus call --session --dest io.github.thiagonegreiros.JimmyClipboard \
  --object-path /io/github/thiagonegreiros/JimmyClipboard \
  --method io.github.thiagonegreiros.JimmyClipboard.ToggleHistory
```

Logs da extensão: `journalctl --user -f -o cat /usr/bin/gnome-shell | grep jimmy`.

Checks:

```sh
pnpm build
cd src-tauri && cargo test && cargo clippy --all-targets
```

## Limitações

- O print cobre um monitor só.
- Arquivos copiados no Nautilus entram como texto (a lista de caminhos).
- Só GNOME. KDE, Sway e X11 não estão no escopo agora.

## Créditos

As ideias de features e de UX vieram do [PastePlus](https://github.com/k7airos/PastePlus) e do [flameshot](https://github.com/flameshot-org/flameshot). Nenhum código deles foi usado.

## Licença

MIT
