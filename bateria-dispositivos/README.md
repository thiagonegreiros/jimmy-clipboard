# Bateria dos Dispositivos

Extensão do GNOME Shell que mostra na barra superior o nível de bateria dos dispositivos conectados: fones, mouse, teclado, controle, celular. A bateria do próprio computador fica de fora, porque o GNOME já mostra.

- Cada dispositivo aparece com o ícone do tipo e a porcentagem. Quando o dispositivo só informa um nível aproximado, aparece o nível (crítica, baixa, normal, alta, cheia).
- Abaixo de 20% (ou em nível baixo/crítico) o texto fica vermelho.
- Clicando no indicador, o menu lista o nome de cada dispositivo.
- Sem nenhum dispositivo com bateria conectado, o indicador some.

Os dados vêm do UPower, então vale para o que o UPower enxerga (`upower -d`).

## Instalar

```sh
./bateria-dispositivos/install.sh
```

O GNOME no Wayland só carrega uma extensão nova depois que você sai e entra de novo na sessão. Na volta, rode `gnome-extensions enable bateria-dispositivos@negreiros.local`.

Testado no GNOME Shell 50.

Logs: `journalctl --user -f -o cat /usr/bin/gnome-shell | grep bateria-dispositivos`.
