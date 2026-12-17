# Nova prova depois da correção da ativação D-Bus (2026-12-17)

Build: `jimmy-clipboard_0.1.0_amd64.AppImage` sha256 `e090be40…`, de `scripts/build-appimage.sh`, com a correção em `run_daemon`.
A 0.1.1 de teste (`e51c014a…`) foi gerada do mesmo código, com só a versão trocada.
Ambiente: `../sessao.sh` (sessão nova `sess4`); pré-condição do CN1 instalada pela janela (`00-instalado.png`).

| CN | CA | Resultado | Evidência | Observado |
|---|---|---|---|---|
| CN2 | CA3 | aprovado | 04-cn2.txt, 04-cn2-super-v.png, 05-cn2-print.png, 01-cn2-repeticao.txt | Depois de sair e entrar, com o download apagado, a primeira cópia ativa o app e entra no histórico, sem panic. Repetido 5 vezes com o app parado antes: 5/5 no histórico, 0 panics e 0 `AddText falhou` (antes da correção, 0 de 3). O processo é a cópia de `~/Applications` com `APPIMAGE` certo |
| (extra) | CA3 | aprovado | 02-ativacao-e-cn3-cn4.txt, 02-print-1a-chamada.png | `Super+V` e `Shift+Super+S` como primeira chamada, com o app parado: abrem o histórico e o editor, sem panic |
| CN3 | CA4 | **reprovado** (regressão) | 02-ativacao-e-cn3-cn4.txt | Com o app rodando, o `Exec` do `.desktop` cai: `Failed to setup app: error encountered during setup hook: name already taken on the bus`, código 134, e o histórico não abre. A instância que estava rodando segue dona do nome |
| CN4 | CA5 | **reprovado** (regressão) | 02-ativacao-e-cn3-cn4.txt, 03-cn4.png | O mesmo, com uma cópia 0.1.0 de outra pasta |
| CN5 | CA6 | aprovado | 04-cn5-atualizar.png, 05-cn5-resultado.png, 05-cn5.txt | Atualizar 0.1.0 → 0.1.1 encerra o PID antigo e substitui a cópia (sha da 0.1.1); o próximo `Super+V` sobe a 0.1.1, sem panic |

Causa da regressão, lida na fonte do zbus 5.19 (`src/connection/mod.rs:704`): `request_name_with_flags` devolve
`Err(Error::NameTaken)` quando o nome já tem dono, não `Ok(RequestNameReply::Exists)`. No `run_daemon`, o `?`
depois do `request_name_with_flags` propaga esse erro, e o braço `Exists | InQueue => hand_over_to_running()` nunca roda.
