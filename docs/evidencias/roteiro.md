# Roteiro: MVP jimmy-clipboard (docs/plano-mvp.md)

Ambiente: GNOME Shell 50.1 headless isolado (monitor virtual 1600×900, Wayland `jimmy-test`), com D-Bus de sessão, dconf, `XDG_DATA_HOME`, `XDG_RUNTIME_DIR` e Pictures próprios. Extensão copiada de `extension/` e app de release `src-tauri/target/release/jimmy-clipboard`, que tem o mesmo sha256 do `~/.local/bin/jimmy-clipboard` instalado. Branch `main`, commit `0abdbe0`.
Dado de teste: app GTK4 de teste `harness/alvo.js` (wm_class `io.test.Alvo`), usado como origem e destino. Digitação, atalhos e mouse por dispositivos virtuais do Clutter, os mesmos que o shell trata como teclado e mouse de verdade. Extensão auxiliar `jimmy-test-helper@local` só para ligar `unsafe_mode` (Eval e Screenshot por D-Bus).
Reproduzir: `harness/sessao.sh <dir>` em segundo plano, depois `source harness/env.sh <dir>; source harness/input.sh`.

| Cenário | CA | Resultado | Evidência | Observado |
|---|---|---|---|---|
| CN1 | CA1 | aprovado | 01-copiar-texto.txt | Ctrl+C de "ola mundo" virou linha `text` com source `io.test.Alvo`; o app subiu por ativação D-Bus |
| CN2 | CA2 | aprovado | 02-copiar-imagem.txt | imagem copiada (vários mimetypes de imagem, sem texto) virou item `image` e `images/<hash>.png` 64×48 |
| CN3 | CA3 | aprovado | 03-copiar-de-novo.txt | mesmo texto e mesma imagem de novo: continuam 2 itens e 1 arquivo, used_at maior |
| CN-senha (novo) | CA4 | aprovado | 04-senha-ignorada.txt | com `x-kde-passwordManagerHint` foi para o clipboard e não entrou no banco |
| CN4 | CA5 | aprovado | 08-poda-300.txt | 305 cópias reais: ficam 300 não fixados + 1 fixado; a imagem mais antiga e o arquivo dela saíram |
| CN5 | CA6, CA7 | aprovado | 05a/05b PNG, 05c-enter-cola.txt | Super+V abre no ponteiro (300,200), focado e por cima; "ola" filtra; Enter colou "ola mundo" no app de teste |
| CN-fechar (novo) | CA6 | aprovado | 06-fechar-historico.txt | Super+V de novo, Esc e clique fora escondem a janela |
| CN-teclado (novo) | CA7 | aprovado | 07-teclado-historico.txt, 07a/07b PNG | Shift+Enter só copia; Ctrl+P fixa (vai ao topo, com ícone); Delete remove; janela limitada à work area |
| CN6 | CA8, CA9, CA10 | reprovado (parcial) | 09a–09f, 09e-FALHA-texto-tentativa2/3.png | tela congelada, seleção com "600 × 350", seta, retângulo, cor, pixelizar e Enter→clipboard+histórico ok; **ferramenta Texto não abre o campo** |
| CN7 | CA10 | aprovado | 10-salvar.txt, 10-salvo.png | Ctrl+S gravou `Screenshots/jimmy-2026-12-16_18-50-28.png` 300×200 em horário local; temporário apagado |
| CN-cancelar (novo) | CA10 | aprovado | 11-cancelar.txt | Esc fecha, apaga o temporário, nada gravado |
| CN8 | CA6 | aprovado | 12-dbus-sem-extensao.txt/.png | com a extensão desligada (sem nome `.Shell`), ToggleHistory por gdbus mostrou a janela |
| CN-caminho (novo) | CA11 | aprovado | 14-caminho-invalido.txt | OpenCapture com /etc/passwd, `../` e arquivo inexistente: InvalidArgs, nada abre |
| CN9 | CA12 | reprovado | 13-segunda-instancia.txt, 13-FALHA-segunda-instancia.txt | a segunda instância não sai: toma o nome D-Bus da primeira |
| CA13 | CA13 | não executado | — | gate de build/teste, rodado pela /executar (estado.md) |

## Reprovados

### CN6, ferramenta Texto (CA9)
- Passo: com a seleção feita, `T` (ou o botão Texto, que fica ativo) e clique dentro da seleção, depois digitar.
- Esperado: um campo aparece no clique e recebe o texto; Enter confirma.
- Observado: nenhum campo aparece (09e). As letras viram atalhos: "abc" trocou a ferramenta para Pixelizar, e o Enter seguinte copiou o recorte sem texto (09f). 3 tentativas, inclusive com clique lento (botão preso 400 ms).
- Pista no código (não corrigido): `onPointerDown` em `src/capture/Capture.tsx` cria `e.text` e o `<input autoFocus onBlur={commitText}>` é montado durante o pointerdown; o foco padrão do mousedown volta para o canvas, o input perde o foco, `commitText` vê valor vazio e descarta. Falta `preventDefault()` no pointerdown desse caminho, ou focar o input depois do pointerup.

### CN9, segunda instância (CA12)
- Passo: com o app rodando (PID 3044491, dono de `io.github.thiagonegreiros.JimmyClipboard`), rodar o binário de novo.
- Esperado: a segunda sai com "jimmy-clipboard já está rodando".
- Observado: a segunda continua rodando sem mensagem (timeout 20 s, código 124). Na tentativa 2, 4 s depois, ela é a dona do nome e a fila não tem mais a primeira. Encerrada a segunda, o nome fica sem dono, a primeira segue viva e órfã, e o próximo Super+V ativa uma terceira. Terminaram 3 processos do app ao mesmo tempo.
- Pista no código (não corrigido): o `Builder::name` do zbus pede o nome permitindo substituição e substituindo o dono atual, então nunca dá `NameTaken`. Pedir o nome com `DoNotQueue` e sem `ReplaceExisting`/`AllowReplacement`, e sair quando a resposta não for "primary owner"; e encerrar o processo quando perder o nome.

## Sem prova neste ambiente

- Sessão real com o seu usuário: aqui é headless, com outro dconf e monitor virtual 1600×900 em escala 1. Escala fracionária e multimonitor não foram testados.
- Colar em terminal (Ctrl+Shift+V pelo wm_class): não testado, o destino foi um app GTK.
- Teclado físico e layout pt-BR: as teclas vieram por keyval do Clutter.
- Firefox/Chrome como origem de imagem: usada uma textura GTK, que oferece image/png e outros formatos.

APROVADOS 13 · REPROVADOS 2 · NÃO EXECUTADOS 1
