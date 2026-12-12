# Decisiones — sitio-personal

Deducidas del código el 2026-12-12.

## 2026-12-12 · Sitio estático en GitHub Pages, sin build
HTML/CSS/JS escritos a mano, `.nojekyll` para servir los archivos tal cual. Cero coste y cero
mantenimiento de servidor; desplegar = `git push`.

## 2026-12-12 · JavaScript sin dependencias
`assets/app.js` (vanilla, `<canvas>`) en lugar de frameworks: carga rápida y nada que actualizar.
Los datos de la página (proyectos, habilidades, artículos) van en un JSON embebido `<script id="datos">`.

## 2026-12-12 · Dos páginas por idioma en vez de i18n en JS
`/` (ES) y `/en/` (EN) como HTML independientes con `hreflang`; un script en el `<head>` redirige a
`/en/` si el navegador no está en español, salvo elección explícita guardada en `localStorage`.

## 2026-12-12 · Cache-busting por parámetro de versión
`sitio.css?v=…` y `app.js?v=…` con marca de fecha-hora, porque GitHub Pages cachea los estáticos.

## 2026-12-12 · Simuladores como subcarpetas autocontenidas
Cada simulador vive en su carpeta con su `index.html` y su `og.jpg`, enlazable por sí mismo y
embebido en la portada mediante un visor `<iframe>`. Se nombran por su artículo.

## 2026-12-12 · Páginas públicas de Saga alojadas aquí
`saga/` aporta la página de inicio, privacidad y condiciones que exige Google para la pantalla de
consentimiento OAuth de Saga, aprovechando el dominio ya público. Estilo propio (`/estilo.css`).

## 2026-12-12 · Posicionamiento «AI Engineer»
Titular, metadatos, JSON-LD y portada orientados a AI Engineer (agentes de IA, SDD), en línea con
el perfil de LinkedIn.
