# Roteiro: correções da prova (docs/plano-correcoes.md)

Ambiente: o mesmo da rodada anterior (`docs/evidencias/roteiro.md`): GNOME Shell 50.1 headless isolado, 1600×900. Binário de release recompilado às 18:58 com as correções. Branch `main`, base `0abdbe0` + correções não commitadas (`src-tauri/src/lib.rs`, `src/capture/Capture.tsx`).
Dado de teste: app GTK4 `../harness/alvo.js`; teclado e mouse virtuais do Clutter.
Reproduzir: `../harness/sessao.sh <dir>` em segundo plano, abrir o app de teste e copiar algo, depois `./cn6-editor.sh <dir>` e `./cn9-instancia.sh <dir>`.

| Cenário | CA | Resultado | Evidência | Observado |
|---|---|---|---|---|
| CN6 de novo | CF1 (CA9), CA8, CA10 | aprovado | 01-cn6.txt, 01a–01d | `T` + clique abre o campo; "teste jimmy" entra no campo (o "b" e o "m" não trocaram de ferramenta); Enter confirma e a captura continua aberta; o Enter seguinte copia o recorte 600×350 com texto, seta, retângulo e pixelizar; item no histórico; temporário apagado |
| CN7 de novo | CA10 | aprovado | 02-cn7.txt, 02-salvo.png | Ctrl+S salvou 300×200 com o texto "salvo" |
| Cancelar de novo | CF1, CA10 | aprovado | 03-cancelar.txt, 03a | 1º Esc fecha só o campo e descarta "nada"; 2º Esc fecha a captura; nada gravado; temporário apagado |
| CN9 de novo | CF2 (CA12) | aprovado | 04-cn9.txt | segunda instância: "jimmy-clipboard já está rodando", código 0; o dono do nome continua o PID 3062701; Super+V abre pela original; um processo só |
| CF3 | CF3 | não executado | — | sem caminho de usuário para tirar o nome: sem AllowReplacement, o barramento só solta o nome quando o app desconecta. Visto só que a escuta subiu sem erro (0 linhas "não deu para observar NameLost" no log) |
| CF4 | CF4 | não executado | — | gate da /executar (estado.md) |

## Sem prova neste ambiente

- O mesmo da rodada anterior: sessão real, escala fracionária, multimonitor, teclado físico pt-BR.

APROVADOS 4 · REPROVADOS 0 · NÃO EXECUTADOS 2
