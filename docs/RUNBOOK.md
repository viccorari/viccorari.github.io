# Runbook — sitio-personal

## Instalar
No hay dependencias. `git clone https://github.com/viccorari/viccorari.github.io.git`

## Correr en local
```bash
python3 -m http.server 8000
# http://localhost:8000/      (ES)
# http://localhost:8000/en/   (EN; si el navegador no está en español, / redirige aquí)
```
Para forzar ES tras la redirección: en la consola, `localStorage.setItem('idioma','es')`.
Las páginas de `saga/` usan rutas absolutas (`/estilo.css`), así que hay que servir desde la raíz.

## Probar
No hay pruebas automáticas. Comprobación manual mínima:
- `/`, `/en/`, los tres simuladores y `saga/` cargan sin errores en la consola.
- Menú móvil, tema, cambio de idioma y filtros de proyectos funcionan.
- Paridad ES/EN: `diff <(grep -o 'id="[^"]*"' index.html) <(grep -o 'id="[^"]*"' en/index.html)` sin salida.
- Enlaces rotos (opcional): `npx linkinator http://localhost:8000 --recurse`.

## Desplegar
```bash
git push origin main
```
GitHub Pages publica `main` en la raíz en ~1 min. Si cambiaste `sitio.css` o `app.js`, sube antes el
`?v=` en `index.html` y `en/index.html`.

## Diagnosticar
- **No se ve el cambio:** caché del navegador o de Pages → revisar el `?v=`; recargar forzado; ver
  el estado del despliegue con `gh run list -R viccorari/viccorari.github.io`.
- **La vista previa al compartir (LinkedIn/WhatsApp) no cambia:** las redes cachean `og:image`;
  usar LinkedIn Post Inspector o cambiar el nombre/consulta de la imagen.
- **Simulador IK en blanco:** falla el CDN de three.js r128 (cdnjs/jsdelivr).
- **Siempre va a inglés:** hay `idioma=en` en `localStorage` o el navegador no está en español.
- **Google OAuth rechaza la app de Saga:** verificar que `saga/privacidad.html` y `saga/terminos.html`
  respondan 200 en el dominio público.
