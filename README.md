# Gastos

Web app personal para apuntar gastos e ingresos desde el iPhone. Los meses van de nómina a nómina.

- **Privada.** Los datos se guardan solo en el dispositivo (`localStorage`). No hay servidor, cuentas ni base de datos. Este repositorio contiene únicamente el código.
- **Funciona sin conexión.** Lo gestiona el service worker `sw.js`.
- **Sin dependencias.** Es HTML, CSS y JavaScript sin compilar.

## Instalar en el iPhone
1. Abre la URL de GitHub Pages en **Safari**.
2. Toca Compartir y luego **Añadir a pantalla de inicio**.
3. Abre la app desde el icono, ve a **Ajustes → Importar / restaurar** y elige `movimientos-import.json`.

## Copias de seguridad
Ve a **Ajustes → Exportar copia** y guarda el JSON en iCloud Drive. La app te avisa si llevas más de 30 días sin hacer una.

## Regenerar la importación desde el Excel
```bash
python3 tools/convert_excel.py MOVIMIENTOS.xlsx privado/movimientos-import.json
```
El script comprueba que los totales de cada mes coinciden con el Excel. La carpeta `privado/` está en `.gitignore`.

## Publicar cambios
Sube `VERSION` en `sw.js` para que el iPhone descargue la versión nueva.
