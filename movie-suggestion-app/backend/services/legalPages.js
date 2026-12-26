// The Privacy Policy and the Terms and Community Rules, as plain pages the server
// shows at /privacy and /terms (Spanish with ?lang=es or a Spanish browser).
// Both apps link here, and these are the addresses to give Apple and Google.
// Before launch, read them through and set SUPPORT_EMAIL in .env.
const UPDATED = { en: 'December 26, 2026', es: '26 de diciembre de 2026' };

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function contactLine(lang, email) {
  if (email) {
    const a = `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`;
    return lang === 'es' ? `Escríbenos a ${a}, o usa Enviar comentarios en Ajustes dentro de la app.` : `Email ${a}, or use Send Feedback in the app's Settings.`;
  }
  return lang === 'es' ? 'Usa Enviar comentarios en Ajustes dentro de la app.' : "Use Send Feedback in the app's Settings.";
}

const PRIVACY = {
  en: email => `
<h1>Privacy Policy</h1>
<p class="updated">Last updated ${UPDATED.en}</p>
<p>Reel Society is a movie club app: friends suggest movies, a wheel picks one, and everyone watches and trades short video reviews. This page says what Reel Society keeps about you, why, and what you can do about it.</p>
<h2>What we keep</h2>
<ul>
<li><b>Your account:</b> your username, email address and password (stored only as a one-way hash, never readable).</li>
<li><b>Your profile, if you add it:</b> your real name (shown only if you turn that on), a profile picture or movie avatar, your favorite movie and director, favorite genres, genres to avoid, top 4 favorites, watchlist, and who can see your profile.</li>
<li><b>Your clubs:</b> the clubs you join, your suggestions, vetoes, votes on times, watch dates, "watched" marks, star ratings and written reviews, score predictions and hot take votes.</li>
<li><b>Videos and messages:</b> your video reviews, their captions, and chat messages. Phones record where a video was filmed; Reel Society wipes that location from every video when it's uploaded. Location data is removed from profile pictures and screenshots too.</li>
<li><b>Letterboxd, if you import it:</b> the titles, years, dates, ratings and watchlist from the files you choose. Only you see these.</li>
<li><b>Safety:</b> people you block, and reports you send.</li>
<li><b>Feedback, if you send it:</b> your message, an optional screenshot, the app version and your device type.</li>
<li><b>Notifications:</b> your alerts and which kinds you want.</li>
</ul>
<h2>What we don't do</h2>
<ul>
<li>No ads, no analytics, and no tracking across other apps or websites.</li>
<li>We never sell or rent your information, and we don't share it for advertising.</li>
<li>Reel Society doesn't use your location, contacts or photo library beyond the photo or video you pick.</li>
</ul>
<h2>Who sees what</h2>
<ul>
<li>Members of a club see what you post in that club: suggestions, ratings, reviews, videos and messages. A guest you invite to one movie night sees that night only.</li>
<li>Your profile is visible to people in your clubs, or to anyone with your profile link if you choose that.</li>
<li>People you block can't see your posts, and you don't see theirs.</li>
<li>Captions are made on our own server; your videos are not sent to any outside service.</li>
<li>Movie searches and movie IDs go to The Movie Database (TMDB) and Watchmode to get movie details and where to watch. Nothing about you is sent with them.</li>
</ul>
<h2>Your choices</h2>
<ul>
<li><b>Download your data:</b> Profile, then Privacy &amp; Safety, then Download My Data.</li>
<li><b>Delete your account:</b> Profile, then Privacy &amp; Safety, then Delete Account. Your account, picture, ratings, reviews, videos, messages and lists are deleted. Movie nights you were part of stay in your clubs' history as "Former member".</li>
<li>You can change your profile, who sees it, and your notifications at any time.</li>
</ul>
<h2>How long we keep it</h2>
<p>We keep your information while your account exists. When you delete something, it is removed right away; copies in our backups are gone within 30 days.</p>
<h2>Security</h2>
<p>Reel Society only works over encrypted connections (HTTPS). Passwords are hashed, video links expire, and only club members can open a club's content.</p>
<h2>Children</h2>
<p>Reel Society is not meant for children under 13, and we don't knowingly keep information about them. If you think a child has made an account, contact us and we'll delete it.</p>
<h2>Changes</h2>
<p>If this policy changes, we'll update the date above and tell you in the app when the change matters.</p>
<h2>Contact</h2>
<p>${contactLine('en', email)}</p>`,
  es: email => `
<h1>Política de privacidad</h1>
<p class="updated">Última actualización: ${UPDATED.es}</p>
<p>Reel Society es una app de club de cine: los amigos sugieren películas, una ruleta elige una y todos la ven e intercambian reseñas cortas en video. Esta página explica qué guarda Reel Society sobre ti, para qué y qué puedes hacer.</p>
<h2>Qué guardamos</h2>
<ul>
<li><b>Tu cuenta:</b> tu nombre de usuario, correo y contraseña (guardada solo como un código de una vía, nunca legible).</li>
<li><b>Tu perfil, si lo completas:</b> tu nombre real (solo se muestra si lo activas), una foto de perfil o avatar de cine, tu película y director favoritos, géneros favoritos, géneros a evitar, tus 4 favoritas, tu lista de pendientes y quién puede ver tu perfil.</li>
<li><b>Tus clubes:</b> los clubes a los que te unes, tus sugerencias, vetos, votos de horario, fechas, marcas de "vista", calificaciones y reseñas escritas, predicciones y votos de opinión polémica.</li>
<li><b>Videos y mensajes:</b> tus reseñas en video, sus subtítulos y los mensajes del chat. Los teléfonos registran dónde se grabó un video; Reel Society borra esa ubicación de cada video al subirlo. También se borra la ubicación de las fotos de perfil y capturas.</li>
<li><b>Letterboxd, si lo importas:</b> los títulos, años, fechas, calificaciones y lista de pendientes de los archivos que elijas. Solo tú los ves.</li>
<li><b>Seguridad:</b> las personas que bloqueas y los reportes que envías.</li>
<li><b>Comentarios, si los envías:</b> tu mensaje, una captura opcional, la versión de la app y el tipo de dispositivo.</li>
<li><b>Notificaciones:</b> tus alertas y cuáles quieres recibir.</li>
</ul>
<h2>Qué no hacemos</h2>
<ul>
<li>Sin anuncios, sin analíticas y sin rastreo en otras apps o sitios web.</li>
<li>Nunca vendemos ni alquilamos tu información, ni la compartimos para publicidad.</li>
<li>Reel Society no usa tu ubicación, tus contactos ni tu galería más allá de la foto o el video que elijas.</li>
</ul>
<h2>Quién ve qué</h2>
<ul>
<li>Los miembros de un club ven lo que publicas en ese club: sugerencias, calificaciones, reseñas, videos y mensajes. Un invitado a una noche de cine ve solo esa noche.</li>
<li>Tu perfil lo ven las personas de tus clubes, o cualquiera con el enlace si eliges eso.</li>
<li>Las personas que bloqueas no ven tus publicaciones, y tú no ves las suyas.</li>
<li>Los subtítulos se hacen en nuestro propio servidor; tus videos no se envían a ningún servicio externo.</li>
<li>Las búsquedas e identificadores de películas van a The Movie Database (TMDB) y Watchmode para obtener los detalles y dónde verlas. No se envía nada sobre ti.</li>
</ul>
<h2>Tus opciones</h2>
<ul>
<li><b>Descargar tus datos:</b> Perfil, luego Privacidad y seguridad, luego Descargar mis datos.</li>
<li><b>Borrar tu cuenta:</b> Perfil, luego Privacidad y seguridad, luego Borrar cuenta. Se borran tu cuenta, foto, calificaciones, reseñas, videos, mensajes y listas. Las noches de cine en las que participaste quedan en el historial de tus clubes como "Ex miembro".</li>
<li>Puedes cambiar tu perfil, quién lo ve y tus notificaciones cuando quieras.</li>
</ul>
<h2>Cuánto tiempo lo guardamos</h2>
<p>Guardamos tu información mientras exista tu cuenta. Cuando borras algo, se quita de inmediato; las copias en nuestros respaldos desaparecen en 30 días.</p>
<h2>Seguridad</h2>
<p>Reel Society solo funciona con conexiones cifradas (HTTPS). Las contraseñas se guardan como código de una vía, los enlaces de video vencen y solo los miembros de un club pueden abrir su contenido.</p>
<h2>Niños</h2>
<p>Reel Society no está pensada para menores de 13 años, y no guardamos a sabiendas información sobre ellos. Si crees que un niño creó una cuenta, contáctanos y la borraremos.</p>
<h2>Cambios</h2>
<p>Si esta política cambia, actualizaremos la fecha de arriba y te avisaremos en la app cuando el cambio importe.</p>
<h2>Contacto</h2>
<p>${contactLine('es', email)}</p>`,
};

const TERMS = {
  en: email => `
<h1>Terms and Community Rules</h1>
<p class="updated">Last updated ${UPDATED.en}</p>
<p>By creating a Reel Society account, you agree to these terms. They're short because the idea is simple: be good to your clubmates.</p>
<h2>Community rules</h2>
<p>There is no tolerance for objectionable content or abusive people. Don't post anything that is:</p>
<ul>
<li>hateful, harassing, threatening or bullying, toward anyone;</li>
<li>sexually explicit, or sexual in any way involving minors;</li>
<li>violent or gory beyond talking about a movie's content;</li>
<li>someone else's private information, or pictures of people who didn't agree to it;</li>
<li>spam, scams, or links meant to trick people;</li>
<li>illegal, or someone else's copyrighted work (talking about a movie is fine; uploading the movie is not).</li>
</ul>
<h2>Keeping clubs safe</h2>
<ul>
<li>You can report any message, review, rating or person with ···, and block anyone so you no longer see each other's posts.</li>
<li>Club leaders can remove posts and members from their club.</li>
<li>We review reports within 24 hours. We remove content that breaks these rules and remove the accounts of people who post it.</li>
</ul>
<h2>Your content</h2>
<p>You own what you post. You give Reel Society permission to store it and show it to the people you shared it with (your club, or a guest you invited), only to run the app. Delete it, or your account, and that permission ends.</p>
<h2>Your account</h2>
<ul>
<li>You need to be at least 13 years old.</li>
<li>Keep your password to yourself. You're responsible for what happens on your account.</li>
<li>You can delete your account at any time in Privacy &amp; Safety.</li>
</ul>
<h2>Movie information</h2>
<p>Movie details come from The Movie Database (TMDB), and where-to-watch information from Watchmode and JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming availability can change without notice.</p>
<h2>The app itself</h2>
<p>Reel Society is offered as it is. We work to keep it running and your information safe, but we can't promise it will never have problems. We may update the app and these terms; if a change matters, we'll tell you in the app.</p>
<h2>Contact</h2>
<p>${contactLine('en', email)}</p>`,
  es: email => `
<h1>Términos y normas de la comunidad</h1>
<p class="updated">Última actualización: ${UPDATED.es}</p>
<p>Al crear una cuenta de Reel Society, aceptas estos términos. Son cortos porque la idea es sencilla: trata bien a tus compañeros de club.</p>
<h2>Normas de la comunidad</h2>
<p>No toleramos contenido ofensivo ni a personas abusivas. No publiques nada que sea:</p>
<ul>
<li>odio, acoso, amenazas o intimidación hacia cualquier persona;</li>
<li>sexualmente explícito, o sexual de cualquier forma que involucre a menores;</li>
<li>violento o sangriento más allá de hablar del contenido de una película;</li>
<li>información privada de otra persona, o fotos de personas que no dieron su permiso;</li>
<li>spam, estafas o enlaces hechos para engañar;</li>
<li>ilegal, u obra con derechos de autor de otra persona (hablar de una película está bien; subir la película, no).</li>
</ul>
<h2>Clubes seguros</h2>
<ul>
<li>Puedes reportar cualquier mensaje, reseña, calificación o persona con ···, y bloquear a quien quieras para dejar de ver sus publicaciones mutuamente.</li>
<li>Los líderes de club pueden quitar publicaciones y miembros de su club.</li>
<li>Revisamos los reportes en menos de 24 horas. Quitamos el contenido que rompe estas normas y eliminamos las cuentas de quienes lo publican.</li>
</ul>
<h2>Tu contenido</h2>
<p>Lo que publicas es tuyo. Le das permiso a Reel Society para guardarlo y mostrarlo a las personas con quienes lo compartiste (tu club, o un invitado), solo para que la app funcione. Si lo borras, o borras tu cuenta, ese permiso termina.</p>
<h2>Tu cuenta</h2>
<ul>
<li>Necesitas tener al menos 13 años.</li>
<li>No compartas tu contraseña. Eres responsable de lo que pase en tu cuenta.</li>
<li>Puedes borrar tu cuenta cuando quieras en Privacidad y seguridad.</li>
</ul>
<h2>Información de películas</h2>
<p>Los detalles de las películas vienen de The Movie Database (TMDB), y dónde verlas, de Watchmode y JustWatch. Este producto usa la API de TMDB, pero TMDB no lo respalda ni lo certifica. La disponibilidad en streaming puede cambiar sin aviso.</p>
<h2>La app</h2>
<p>Reel Society se ofrece tal como es. Trabajamos para que funcione y tu información esté segura, pero no podemos prometer que nunca tenga problemas. Podemos actualizar la app y estos términos; si un cambio importa, te avisaremos en la app.</p>
<h2>Contacto</h2>
<p>${contactLine('es', email)}</p>`,
};

function page(kind, lang, email) {
  const l = lang === 'es' ? 'es' : 'en';
  const body = (kind === 'terms' ? TERMS : PRIVACY)[l](email);
  const other = l === 'es' ? '<a href="?lang=en">English</a>' : '<a href="?lang=es">Español</a>';
  const title = kind === 'terms' ? (l === 'es' ? 'Términos y normas de la comunidad' : 'Terms and Community Rules') : (l === 'es' ? 'Política de privacidad' : 'Privacy Policy');
  return `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Reel Society</title>
<style>body{font:17px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:720px;margin:0 auto;padding:32px 20px 64px;color:#1c1a17;background:#f3eee5}
h1{font-size:30px;line-height:1.2;margin:8px 0}h2{font-size:20px;margin-top:32px}a{color:#0263a3}.updated{color:#5f584d;margin-top:0}li{margin:6px 0}
nav{display:flex;justify-content:space-between;font-weight:700}@media(prefers-color-scheme:dark){body{background:#16140f;color:#efe8dc}a{color:#74b8ee}.updated{color:#a69d8f}}</style></head>
<body><nav><span>Reel Society</span>${other}</nav><main>${body}</main></body></html>`;
}

module.exports = { page };
