# Estado — sitio-personal

_Observado el 2026-12-12 sobre `main` (ab9c49d, árbol limpio)._

## Estado
Activo y publicado en GitHub Pages (https://viccorari.github.io/). Sitio estático sin build ni
dependencias; 31 commits entre el 2026-11-22 y el 2026-12-09.

## Hecho
- Portada interactiva ES/EN (web v3): escorpión/hexápodo con cinemática inversa que sigue al cursor,
  malla de aprendizaje federado, brazo FABRIK, terminal, contadores, tema claro/oscuro y barra de progreso.
- Redirección automática a `/en/` si el navegador no está en español (respeta la elección guardada en `localStorage`).
- Secciones: Perfil, AI Engineering (SDD), Docencia, Doctorado, Simuladores (visor integrado en `<iframe>`),
  Proyectos (filtro múltiple por tecnología), Laboratorio (demos de artículos), Experiencia, Investigación,
  Premios, Competencias y Contacto. Menú móvil a pantalla completa.
- Simuladores: hexápodo HS-422 (v15), humanoide de 22 GDL e IK por imitación en brazo antropomórfico (three.js).
- SEO: canonical, hreflang, Open Graph/Twitter con `portada.jpg`, JSON-LD `Person`.
- CV en PDF (ES y EN), enlaces a las tesis en el repositorio de la UCSP, DOIs de LARS 2018 y 2024.
- Páginas públicas de Saga: `saga/index.html`, `privacidad.html` y `terminos.html` (para OAuth de Google).
- Último trabajo (2026-12-08/09): avance «imitación humana en un chip de bajo costo» (ESP32),
  «Professor/Lecturer» en docencia (EN) y varias iteraciones de la imagen de vista previa.

## Pendiente
- No hay pruebas ni verificación automática (enlaces rotos, HTML válido, paridad ES/EN).
- La paridad ES/EN es manual; es fácil que diverjan (los ids hoy coinciden).
- El generador de los CV PDF (y posiblemente del HTML con el JSON `datos`) no está en este repo:
  ubicarlo y documentarlo.
- Dependencia de CDN (three.js r128, Google Fonts) en los simuladores.

## Notas
- `saga/index.html` publica un correo de contacto personal; es intencional (lo pide Google para OAuth).
- `estilo.css` de la raíz solo lo usan las páginas de `saga/`; el resto usa `assets/sitio.css`.
