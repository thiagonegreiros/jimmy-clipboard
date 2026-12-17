# Nova prova depois da correção do NameTaken (2026-12-17)

Build: `jimmy-clipboard_0.1.0_amd64.AppImage` sha256 `ad7dfb1f…` (`scripts/build-appimage.sh`).
A 0.1.1 de teste (`f78fddcc…`) saiu do mesmo código, com só a versão trocada.
Ambiente: `../sessao.sh`, sessão nova `sess5`; o CN1 foi instalado pela janela como pré-condição (`00-instalado.png`).

| CN | CA | Resultado | Evidência | Observado |
|---|---|---|---|---|
| CN2 | CA3 | aprovado | 04-cn2.txt, 04-cn2-super-v.png, 05-cn2-print.png, 01-cn2-repeticao.txt | Depois de sair e entrar, com o download apagado, a primeira cópia ativa o app e entra no histórico. Repetido 5 vezes com o app parado: 5/5, 0 panics, 0 `AddText falhou`. `Super+V` e `Shift+Super+S` abrem. O processo é a cópia de `~/Applications` |
| CN3 | CA4 | aprovado | 03-cn3-cn4.txt, 03-CN3.png | Com o histórico escondido e o app rodando, o `Exec` do `.desktop` abre o histórico; o novo sai com 0 e diz "já está rodando; abri o histórico nele"; dono do nome e número de processos iguais; sem boas-vindas |
| CN4 | CA5 | aprovado | 03-cn3-cn4.txt, 03-CN4.png | O mesmo, com uma cópia 0.1.0 em `~/outra-pasta` |
| CN5 | CA6 | aprovado | 04-cn5-atualizar.png, 05-cn5-resultado.png, 05-cn5.txt | "Atualizar de 0.1.0 para 0.1.1". Depois: cópia com o sha da 0.1.1, `install.json` 0.1.1, PID antigo encerrado; o `Super+V` sobe a 0.1.1, sem panic |
