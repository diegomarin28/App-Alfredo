# Recordatorios con hora

Aprobado por Diego el 30/12/2026 (reloj en Supabase). Lo marcado **(mi criterio)** lo decidió Claude al escribirlo.

## Para qué
Alfredo, que ya usa la app en su iPhone, quiere anotar "mañana a las 9, llamar al médico" en pocos toques y que el aviso le llegue a esa hora. Hoy el formulario arranca en "Todos los años", no tiene hora y todos los avisos salen una vez por día entre las 11:00 y las 11:59.

## Qué cambia

### Formulario
- Orden: **¿Qué te recuerdo?** · **¿Cuándo?** (Hoy / Mañana / Otro día) · **¿A qué hora?** · **Avisarme** · **Se repite** · frase resumen ("Te aviso mañana, jueves 31, a las 9:00") · Guardar.
- Nuevo: Hoy, "No se repite", próxima hora en punto. Desde las 23:00 arranca en Mañana 09:00. Al tocar Mañana u Otro día sin haber cambiado la hora, 09:00 **(mi criterio)**.
- "Otro día" usa el selector de fecha del iPhone. Nunca se escribe el año.
- Avisarme, con hora: A esa hora (por defecto), 1 hora antes, 1 día antes, 3 días, 1 semana, 1 mes, 2 meses. De 1 día en adelante avisa **dos veces**: con esa anticipación y a la hora **(mi criterio)**.
- "Sin hora" deja el aviso diario de las 11, con "El mismo día" por defecto.
- "Posponer, por defecto" sale del formulario; el valor guardado se conserva.
- Una fecha u hora pasada se rechaza: "Esa fecha ya pasó." / "Esa hora ya pasó.". Editar solo el título de uno viejo sigue permitido.
- Se pueden borrar, con Deshacer, igual que en Calendario.

### Cuando llega
- Tocar la notificación abre ese recordatorio con **Listo**, **10 minutos**, **1 hora** y **Mañana** (misma hora). Los botones van en la app porque el iPhone no los muestra en notificaciones web.
- Queda arriba en Recordatorios hasta tocar Listo. Listo se puede deshacer.
- Los que no tienen hora mantienen sus opciones de posponer. Si se posponen más allá de su fecha, vuelven ese día y siguen hasta Listo. Viene marcada la opción más larga que no pase de la fecha (mínimo 1 día).

### Avisos confiables
- Al abrir la app instalada se revisan el permiso y la suscripción, y se renuevan sin preguntar si se puede. Si están apagados, Inicio muestra "Los avisos están apagados" con el botón Activar. Ajustes muestra el estado real.
- Si un aviso lleva más de 10 minutos sin salir, Inicio dice "Hay un aviso atrasado. Avisale a Diego."

### Contame
- "Recordame", "avisame" o "haceme acordar", y toda tarea con hora, crean un recordatorio con fecha y hora. Sin hora dicha, 09:00, visible en la revisión. Una reunión sin "recordame" sigue yendo al Calendario.
- La IA recibe también la hora actual ("en dos horas").

## Lo que Alfredo no tiene que notar
- Los recordatorios existentes no se modifican: sin hora, mismos días de aviso, a las 11.
- Si la base todavía no tiene las columnas nuevas, la app no ofrece hora y guarda como hasta hoy. Nunca promete un aviso que no puede mandar.
- La versión anterior funciona con la base nueva, así que se puede volver atrás.

## Reloj
Supabase (`pg_cron` + `pg_net`) revisa cada minuto y llama a la app solo si hay algo para mandar. El secreto vive en Supabase Vault, no en el repo. El cron diario de Vercel también manda lo atrasado, como respaldo. Precisión esperada: alrededor de un minuto, más lo que tarde Apple.

Si el envío falla, reintenta a los 2 minutos. Dos ejecuciones a la vez no duplican el aviso. Un corte justo después de enviar podría repetirlo: se prefiere repetir antes que perder.

## Límites
- No se toca Supabase ni Vercel: Diego aplica la migración y el reloj a mano. Falta confirmar que el proyecto permite `pg_cron`, `pg_net` y Vault.
- Todo en hora de Montevideo (UTC-3, sin horario de verano). Textos en español rioplatense, letra de 16 px o más, toques de 44 px o más.
- Trabajo en `plan-app`; `main` solo cuando Diego lo pida.

## Fuera de esta etapa
Inicio con lo de hoy y mañana, no perder lo escrito al tocar afuera, Calendario más simple, avisos de tareas y reuniones, borrar tareas, vencimientos, contactos y documentos, teléfonos del exterior.

## Alternativas
- **Reloj en Supabase (elegida):** no suma otro servicio; lleva un paso manual.
- **Vercel Pro:** todo en un lugar, con costo mensual.
- **Notificaciones programadas en el teléfono:** una app web en iPhone no puede.
