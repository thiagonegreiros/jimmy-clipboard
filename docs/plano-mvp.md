# Plano do MVP: jimmy-clipboard

## Objetivo

Ferramenta para Linux (GNOME 50 no Wayland, Ubuntu 26.04) com duas features:

1. **Print com edição**, no estilo do flameshot: atalho, seleção de área sobre a tela congelada, anotação, copiar ou salvar.
2. **Histórico do clipboard**, no estilo do Win+V do Windows: tudo o que é copiado fica guardado, e um atalho abre uma lista para buscar e colar.

O PastePlus (GPLv3) serve só de referência de features e UX. Nenhum código ou asset dele entra no projeto, que é MIT.

## Decisões

- **Alvo:** apenas GNOME no Wayland. No Wayland do GNOME, um app comum não lê o clipboard em segundo plano, não registra atalho global e não se posiciona na tela. Quem faz isso é uma extensão do GNOME Shell.
- **Stack:** Tauri 2 (Rust) com React + TypeScript + Vite. SQLite via rusqlite (bundled). D-Bus via zbus 5 (tokio).
- **Licença:** MIT.

## Arquitetura

```
┌──────────────── GNOME Shell ────────────────┐        ┌────────── app Tauri (daemon) ──────────┐
│ extensão jimmy-clipboard@thiagonegreiros…   │  D-Bus │ io.github.thiagonegreiros.JimmyClipboard│
│ - Meta.Selection owner-changed → lê clip    │ ─────► │  AddText(s text, s source)             │
│ - atalhos Super+V / Shift+Super+S           │        │  AddImage(ay png, s source)            │
│ - Shell.Screenshot → $XDG_RUNTIME_DIR/…png  │        │  OpenCapture(s path)                   │
│ - ativa/posiciona as janelas do app         │        │  ToggleHistory()                       │
│                                             │ ◄───── │                                        │
│ io.github.thiagonegreiros.JimmyClipboard.Shell       │ SQLite + imagens em ~/.local/share/…   │
│  SetText(s) SetImage(ay) Paste()            │        │ janelas: "history" e "capture"         │
└─────────────────────────────────────────────┘        └────────────────────────────────────────┘
```

- O app sobe por ativação D-Bus (arquivo `.service` em `~/.local/share/dbus-1/services`), então não precisa de autostart.
- O app nunca mexe no clipboard diretamente: pede para a extensão via `SetText`/`SetImage`. `Paste()` reativa a janela que estava em foco e manda Ctrl+V (Ctrl+Shift+V em terminais) por um teclado virtual do Clutter.
- As janelas são identificadas pelo título: `jimmy-clipboard:history` e `jimmy-clipboard:capture`. Quando uma delas aparece, a extensão a ativa e a deixa acima das outras. A de histórico vai para perto do ponteiro.
- Atalhos: `Super+V` abre o histórico e `Shift+Super+S` faz o print. `Super+V` hoje abre a bandeja de notificações do GNOME. O script de instalação deixa a bandeja só com `Super+M` e mostra como desfazer.

## Critérios de aceite

- **CA1:** Com o app e a extensão ativos, copiar um texto em qualquer app grava um item no SQLite com o texto e o app de origem (wm_class).
- **CA2:** Copiar uma imagem (image/png, sem text/plain) grava um item de imagem, com o PNG salvo em `~/.local/share/jimmy-clipboard/images/<hash>.png`.
- **CA3:** Copiar de novo um conteúdo igual (mesmo hash) não duplica: o item existente volta para o topo.
- **CA4:** Nada é gravado quando o clipboard vem marcado com `x-kde-passwordManagerHint`.
- **CA5:** O histórico guarda no máximo 300 itens não fixados. Os mais antigos saem, junto com o arquivo de imagem.
- **CA6:** `Super+V` abre a janela de histórico perto do ponteiro, com a busca já em foco. Apertar de novo, `Esc` ou perder o foco esconde a janela.
- **CA7:** Na lista: digitar filtra os textos; ↑/↓ navegam; `Enter` cola o item no app que estava em foco; `Shift+Enter` só copia; `Ctrl+P` fixa ou desafixa; `Delete` remove. Fixados ficam no topo.
- **CA8:** `Shift+Super+S` congela a tela e abre o editor em tela cheia, com a tela escurecida. Arrastar cria a seleção, e o tamanho em pixels aparece junto dela.
- **CA9:** Depois de selecionar, uma barra de ferramentas permite: mover/redimensionar a seleção, retângulo, seta, caneta, marca-texto, texto, pixelizar, escolher cor e espessura, desfazer (`Ctrl+Z`).
- **CA10:** `Enter`/`Ctrl+C` copiam o recorte anotado (na resolução real da tela) para o clipboard, e o recorte entra no histórico. `Ctrl+S` salva em `~/Pictures/Screenshots/jimmy-<data>.png`. `Esc` cancela. Nos três casos a janela fecha e o PNG temporário é apagado.
- **CA11:** `read_capture` só lê arquivos dentro de `$XDG_RUNTIME_DIR/jimmy-clipboard/`.
- **CA12:** Uma segunda instância do app não sobe: o nome D-Bus já tem dono.
- **CA13:** `cargo test`, `cargo clippy`, `pnpm build` e `cargo build` passam sem erro.

## Unidades de trabalho

- **U1, extensão GNOME** (`extension/`): `metadata.json`, `extension.js`, schema GSettings com os dois atalhos. Observa o clipboard, chama o app, exporta a interface `.Shell`, tira o print, ativa as janelas. Cobre CA1, CA2, CA4, CA6 (lado shell), CA8 (captura) e CA10 (clipboard).
- **U2, núcleo Rust** (`src-tauri/src/db.rs`): esquema SQLite, upsert por hash, busca com LIKE escapado e parametrizado, poda, fixar, remover, limpar. Testes unitários em banco em memória. Cobre CA3, CA5 e parte de CA1/CA2.
- **U3, D-Bus e comandos Tauri** (`src-tauri/src/dbus.rs`, `shell.rs`, `commands.rs`, `lib.rs`, `tauri.conf.json`, capabilities): serviço zbus, proxy da extensão, janelas escondidas no início, esconder em vez de fechar, comandos `list_history`, `read_image`, `use_item`, `delete_item`, `toggle_pin`, `clear_history`, `hide_window`, `read_capture`, `present_capture`, `finish_capture` (corpo binário). Cobre CA1–CA2, CA10–CA12.
- **U4, tela de histórico** (`src/history/`): lista, busca, atalhos de teclado, miniaturas, visual escuro no estilo libadwaita. Cobre CA6 e CA7.
- **U5, editor de print** (`src/capture/`): canvas, seleção, alças, ferramentas, texto, pixelizar, exportação na escala real. Cobre CA8–CA10.
- **U6, instalação e docs** (`scripts/install-extension.sh`, `scripts/install-app.sh`, `README.md`, `LICENSE`): copia e compila o schema, ajusta o atalho da bandeja, gera o binário, instala o `.service` do D-Bus. Cobre a instalação.

Dependências: U2 → U3 → (U4, U5). U1 e U6 são independentes, mas o contrato D-Bus acima é a interface entre U1 e U3 e precisa ser seguido à risca.

## Cenários de teste

1. Copiar "olá mundo" no gedit → `sqlite3 ~/.local/share/jimmy-clipboard/history.db "select kind,text,source from items"` mostra a linha. (CA1)
2. Copiar uma imagem no Firefox → item `image` e arquivo PNG em `images/`. (CA2)
3. Copiar "olá mundo" de novo → continua 1 linha, `used_at` maior. (CA3, também coberto por teste unitário)
4. Teste unitário: inserir 305 itens → sobram 300, os fixados são preservados. (CA5)
5. `Super+V` em um terminal → a janela abre; digitar "olá" filtra; `Enter` cola no terminal. (CA6, CA7)
6. `Shift+Super+S` → selecionar uma área, desenhar uma seta, `Enter` → colar no GIMP/LibreOffice mostra o recorte com a seta, e o recorte aparece no histórico. (CA8–CA10)
7. `Ctrl+S` no editor → arquivo em `~/Pictures/Screenshots`. (CA10)
8. `gdbus call --session --dest io.github.thiagonegreiros.JimmyClipboard --object-path /io/github/thiagonegreiros/JimmyClipboard --method io.github.thiagonegreiros.JimmyClipboard.ToggleHistory` abre a janela sem a extensão. (CA6, contrato)
9. Rodar o binário duas vezes → a segunda sai com a mensagem "já está rodando". (CA12)

## Limitações conhecidas do MVP

- O print cobre um monitor só (o principal).
- Uma extensão nova só é carregada pelo GNOME no Wayland depois de sair e entrar na sessão.
- Arquivos copiados no Nautilus entram como texto (lista de URIs).
