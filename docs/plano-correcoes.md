# Plano: correções da prova do MVP

Origem: `docs/evidencias/roteiro.md`, reprovados CN6 (CA9, ferramenta Texto) e CN9 (CA12, segunda instância). Base: `main` em `0abdbe0`.

## Critérios de aceite

- **CF1** (CA9): com a ferramenta Texto ativa, um clique dentro da seleção abre o campo de texto já focado. O que se digita entra no campo e não vira atalho de ferramenta. Enter confirma e o texto aparece no recorte exportado. Esc fecha só o campo. Clicar fora do campo confirma o texto, como já está documentado no topo de `Capture.tsx`.
- **CF2** (CA12): com uma instância dona do nome `io.github.thiagonegreiros.JimmyClipboard`, rodar o binário de novo escreve "jimmy-clipboard já está rodando" no stderr e sai com código 0 sem abrir janela. A primeira instância continua dona do nome e respondendo.
- **CF3** (CA12, robustez): se a instância perder o nome D-Bus por qualquer motivo, ela encerra, em vez de ficar órfã.
- **CF4**: `pnpm build`, `cargo test`, `cargo clippy --all-targets` (0 avisos) e `pnpm tauri build --no-bundle` passam.

## Unidades

- **C1, campo de texto** (`src/capture/Capture.tsx`): o foco não pode voltar ao canvas depois que o campo abre (ex.: `preventDefault` no pointerdown que abre o campo, ou focar depois do pointerup). Cobre CF1.
- **C2, instância única** (`src-tauri/src/lib.rs`, e `dbus.rs` se precisar): pedir o nome com `DoNotQueue` e sem `ReplaceExisting`/`AllowReplacement`, sempre depois de registrar o objeto; sair com a mensagem quando o nome já tem dono; encerrar ao receber `NameLost`. Lógica de decisão testável com teste unitário quando for possível sem barramento. Cobre CF2, CF3.

As duas são independentes e têm caminhos separados.

## Cenários de teste (para a /provar)

1. CN6 de novo: seleção, `T`, clique, digitar "teste jimmy", Enter no campo, depois Enter para copiar → o recorte no histórico mostra o texto. Repetir o CN6 inteiro (seta, retângulo, pixelizar) e o CN7 (Ctrl+S) e o cancelamento, que são da mesma tela.
2. CN9 de novo: com o app rodando, rodar o binário → sai com a mensagem e código 0; o dono do nome continua sendo o PID original; `Super+V` continua abrindo pela instância original.
3. CF3: tirar o nome da instância (ex.: outra conexão pede o nome com `ReplaceExisting` não é possível se ela não permite substituição; então provar pelo teste unitário ou pelo log) — se não houver caminho real de usuário, fica como "não executado" com o motivo.
