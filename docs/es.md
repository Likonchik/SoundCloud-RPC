# SoundCloud RPC · Español

[Windows y Linux](https://github.com/Likonchik/SoundCloud-RPC/releases/tag/v1.3.0) · [English](../README.md)

Comparte lo que escuchas en SoundCloud desde tu perfil de Discord. Tus amigos verán la portada, el título, el artista y el progreso de la pista.

## Instalación

### Windows 10/11 x64

Extrae **SoundCloud-RPC-1.3.0-windows-x64.zip** en una carpeta permanente con permiso de escritura. Haz doble clic en **SoundCloud-RPC.exe** y confirma el registro. No necesitas Python ni permisos de administrador. Sigue los pasos 3 y 4. Para quitar el registro, cierra el navegador y ejecuta `.\SoundCloud-RPC.exe --unregister` en PowerShell desde la carpeta.

El EXE no está firmado. Se probó en Wine con un servidor de Discord simulado.

### Linux

Necesitas Linux, Firefox 109+ o Zen, Bash, Python 3 y la aplicación de escritorio de Discord.

1. Descarga **SoundCloud-RPC-1.3.0-linux.zip** y extrae el archivo en una carpeta permanente. El XPI por sí solo no incluye el conector local.
2. Abre una terminal en esa carpeta y ejecuta `bash install.sh` sin sudo. Si mueves la carpeta, repite este paso.
3. Inicia Discord. Abre `about:debugging#/runtime/this-firefox` en el navegador, pulsa «Cargar complemento temporal» y elige `extension/manifest.json`.
4. Recarga SoundCloud y reproduce una pista. Pulsa la nube naranja y elige «Probar conexión».

Esta versión no está firmada. Repite el paso 3 cada vez que reinicies el navegador.

## Ajustes

Elige entre «Escuchando» y «Jugando», cambia el idioma y decide si quieres mostrar enlaces y pistas en pausa. El ID de cliente ya está configurado. Puedes cambiarlo o restablecerlo en «Avanzado».

Discord puede mostrar datos de la pista, la portada, el progreso, la lista de reproducción, los «Me gusta» y los enlaces. Desactiva el interruptor superior antes de escuchar en privado.
