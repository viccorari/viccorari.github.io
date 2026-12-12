# CLAUDE.md — sitio-personal (viccorari.github.io)

## Qué es
Web personal y portafolio de Víctor Cornejo, publicada en GitHub Pages: https://viccorari.github.io/
Bilingüe (ES en `/`, EN en `/en/`), con CV en PDF, simuladores de los artículos/tesis y las páginas
públicas de Saga (privacidad y condiciones, que exige la verificación OAuth de Google).

## Stack
- HTML + CSS + JavaScript **sin dependencias ni build** (vanilla, `<canvas>`).
- `.nojekyll`: GitHub Pages sirve los archivos tal cual (sin Jekyll).
- Simuladores autocontenidos; `inverse-kinematics-imitation/` usa three.js r128 desde CDN.

## Estructura
```
index.html                     Portada ES (incluye JSON <script id="datos"> que lee app.js)
en/index.html                  Portada EN (misma estructura e ids que la ES)
assets/sitio.css, app.js       Estilos y escenas (escorpión con IK, malla federada, brazo FABRIK, terminal, filtros, tema, idioma)
assets/CV_Victor_Cornejo_{ES,EN}.pdf   CV público (generado con Chrome headless, fuera del repo)
assets/portada.jpg             Imagen Open Graph (vista previa al compartir)
assets/foto.jpg, avance_esp32.webp
hexapodo/                      Simulador 3D del hexápodo HS-422 + propuesta.pdf
humanoid-imitation-22dof/      Simulador del artículo del humanoide de 22 GDL (+ og.jpg)
inverse-kinematics-imitation/  Simulador del artículo de IK por imitación (+ JSON de demos CMU, og.jpg)
saga/                          Páginas públicas de Saga (index, privacidad, términos) con /estilo.css
estilo.css                     Estilo solo de las páginas de saga/
```

## Comandos
- Ver en local: `python3 -m http.server 8000` → http://localhost:8000/
- Desplegar: `git push origin main` (GitHub Pages publica la rama `main` en la raíz).

## Convenciones
- Todo cambio de contenido se hace **en las dos versiones** (`index.html` y `en/index.html`) y en el
  JSON `datos` de cada una si toca proyectos, habilidades o artículos.
- Al cambiar `sitio.css` o `app.js`, sube el parámetro `?v=AAAAMMDDhhmm` en **ambos** HTML (cache-busting).
- Al cambiar `portada.jpg`, actualiza también `og:image:width/height` si cambian las dimensiones.
- Los CV PDF se regeneran fuera del repo y solo se reemplazan aquí.
- Commits en español, cortos y descriptivos.
- Nada de datos privados en el sitio (es público): solo lo que Victor quiera mostrar.

## Regla
Al terminar una sesión de trabajo, actualiza `docs/STATE.md`.
