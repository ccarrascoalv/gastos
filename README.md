# Gastos

Web app personal para apuntar gastos e ingresos desde el iPhone. Los meses van de nómina a nómina.

- **Privada.** Este repositorio contiene únicamente el código. Tus datos se guardan en el dispositivo y, si activas la sincronización, en un archivo `datos.json` dentro de un repositorio **privado** tuyo.
- **Sincronizada entre iPhone y PC.** Cada dispositivo sincroniza con el repositorio privado: al abrir la app, al volver a ella, tras cada cambio y al recuperar la conexión. Si cambias cosas en dos dispositivos a la vez, se mezclan movimiento a movimiento. El historial de git sirve de copia de seguridad.
- **Funciona sin conexión.** Lo gestiona el service worker `sw.js`.
- **Sin dependencias.** Es HTML, CSS y JavaScript sin compilar.

## Instalar en el iPhone
1. Abre la URL de GitHub Pages en **Safari**.
2. Toca Compartir y luego **Añadir a pantalla de inicio**.
3. Abre la app desde el icono, ve a **Ajustes → Importar / restaurar** y elige `movimientos-import.json`.

## Activar la sincronización (una vez)
1. Crea en GitHub un repositorio **privado** vacío, por ejemplo `gastos-datos`.
2. Ve a GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - En *Repository access*, elige **Only select repositories** → `gastos-datos`.
   - En *Permissions* (pestaña **Repositories**), pulsa **+ Add permissions**, busca **Contents** y cambia su desplegable de *Read-only* a **Read and write**. *Metadata (Read-only)* se añade solo.
   - Pulsa **Generate token** y cópialo en ese momento: GitHub no lo vuelve a mostrar.
3. En la app, ve a **Ajustes → Sincronización**, pon `usuario/gastos-datos` y el token, y pulsa **Conectar**.
4. En el otro dispositivo, usa **Copiar código para otro dispositivo** en el primero y pega el código en el campo del token.

El token se guarda solo en cada dispositivo: no va en las copias ni en GitHub. La app rechaza conectarse a un repositorio público.

## Copias de seguridad
Ve a **Ajustes → Exportar copia** y guarda el JSON en iCloud Drive. La app te avisa si llevas más de 30 días sin hacer una.

## Regenerar la importación desde el Excel
```bash
python3 tools/convert_excel.py MOVIMIENTOS.xlsx privado/movimientos-import.json
```
El script comprueba que los totales de cada mes coinciden con el Excel. La carpeta `privado/` está en `.gitignore`.

## Publicar cambios
Sube `VERSION` en `sw.js` para que el iPhone descargue la versión nueva.
