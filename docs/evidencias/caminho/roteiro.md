# Roteiro: salvar e copiar o caminho do screenshot

Ambiente: GNOME Shell 50.1 headless isolado (`../harness/sessao.sh`), 1600×900. Binário de release das 19:11, posterior à última mudança no código (19:09). Branch `main`, base `36aeab7` + mudança não commitada (`commands.rs`, `api.ts`, `Capture.tsx`, `README.md`).
Dado de teste: app GTK4 `../harness/alvo.js`; teclado e mouse virtuais do Clutter. CN1–CN3 com Pictures em `/tmp/...`; CN4–CN6 com a sessão inteira em `/home/negreiros/.cache/jimmy-prova` (apagada no fim) e `XDG_PICTURES_DIR` em `.../Imagens`.
Reproduzir CN1: `./cn-caminho.sh <dir>`; os demais estão nos comandos registrados em cada .txt.
Sem plano escrito: cenários montados pelo diff e pelo pedido, confirmados com o usuário.

| Cenário | Resultado | Evidência | Observado |
|---|---|---|---|
| CN1 Ctrl+Shift+C | aprovado | 01-atalho.txt | PNG 300×200 salvo; clipboard só `text/plain` com o caminho absoluto; item de texto no histórico (origem jimmy-clipboard); janela fechada; 0 temporários |
| CN2 botão da barra | aprovado | 02-barra.png, 02-botao.txt | botão de corrente entre Salvar e Cancelar; segundo arquivo com outro nome; caminho no clipboard e no histórico |
| CN3 Ctrl+C sem Shift (regressão) | aprovado | 04-ctrl-c.txt | clipboard `image/png`, nenhum arquivo novo |
| CN4 (novo) pasta dentro da home | aprovado | 05-cn4-home.txt, 05-cn4-salvo.png | caminho `/home/negreiros/.cache/jimmy-prova/Imagens/Screenshots/jimmy-2026-12-16_19-15-45.png`; arquivo existe, com a anotação "home" |
| CN5 (novo) Ctrl+V do caminho | aprovado | 06-cn5-colar.txt, 06-cn5-colado.png | texto colado idêntico ao caminho |
| CN6 (novo) histórico | aprovado | 07-cn6-historico.txt/.png | caminho no topo do Super+V, origem jimmy-clipboard |

## Sem prova neste ambiente

- A sua pasta real `~/Imagens` (`XDG_PICTURES_DIR="$HOME/Imagens"`): o caminho na sua sessão deve ser `/home/negreiros/Imagens/Screenshots/...`; aqui foi uma pasta dentro da home com a mesma regra.
- Sessão real, teclado físico, escala fracionária e multimonitor, como nas rodadas anteriores.

APROVADOS 6 · REPROVADOS 0 · NÃO EXECUTADOS 0
