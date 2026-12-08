# Manuel Angel Trenas Web App

Migracion del bot de Telegram a una aplicacion web moderna con Next.js (App Router), TypeScript, TailwindCSS y Framer Motion.

## Stack

- Frontend: Next.js + TypeScript + Tailwind + Framer Motion
- Backend: Next.js Route Handlers (`/app/api/*`)
- Auth: cookie HttpOnly firmada (JWT HS256) + bcrypt
- Datos: Google Sheets + Google Drive (Service Account)
- Tests: Vitest (unit)

## Branding aplicado

- `--brand-accent`: `#F7CC2F`
- `--brand-accent-2`: `#A28932`
- `--brand-bg`: `#0B0B0C`
- `--brand-surface`: `#111113`
- `--brand-text`: `#FFFFFF`
- `--brand-muted`: `#B8B8B8`

Logo usado en header, login y favicon: `public/logoV1.png`.

## Requisitos

- Node.js 20+
- npm 10+
- Service Account de Google Cloud con acceso a Sheets/Drive

## Variables de entorno

Copia `.env.example` a `.env.local` solo si quieres sobrescribir defaults.

Notas:

- Si existe `credentials.json` en la raiz, no hace falta rellenar `GOOGLE_SERVICE_ACCOUNT_*`.
- `GOOGLE_USERS_SHEET_NAME`, `GOOGLE_QUESTIONS_SHEET_NAME`, `GOOGLE_REVISION_SHEET_NAME`, `GOOGLE_REVISION_WORKSHEET_NAME`, `GOOGLE_ROUTINE_SHEET_NAME`, `GOOGLE_ROUTINE_EXERCISES_WORKSHEET_NAME`, `GOOGLE_ROUTINE_LOGS_WORKSHEET_NAME`, `GOOGLE_DRIVE_ROOT_FOLDER_ID` y `GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID` ya tienen valores por defecto.
- Si defines `GOOGLE_ROUTINE_EXERCISES_SPREADSHEET_ID` y/o `GOOGLE_ROUTINE_LOGS_SPREADSHEET_ID`, la app usa esos archivos directamente (prioridad sobre `GOOGLE_ROUTINE_SHEET_NAME`).
- En desarrollo, si no defines `SESSION_SECRET`, se usa un valor local de fallback.
- En produccion, `SESSION_SECRET` si es obligatorio.
- Para restablecer contrasena por email, configura SMTP (`SMTP_*`) y opcionalmente `APP_BASE_URL`.

Variables disponibles:

```bash
GOOGLE_SERVICE_ACCOUNT_EMAIL=
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY=
GOOGLE_SERVICE_ACCOUNT_PROJECT_ID=
GOOGLE_SERVICE_ACCOUNT_CLIENT_ID=
GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY_ID=
# o GOOGLE_SERVICE_ACCOUNT_JSON={...}

GOOGLE_USERS_SHEET_NAME=Users
GOOGLE_QUESTIONS_SHEET_NAME=Preguntas
GOOGLE_REVISION_SHEET_NAME=Revisiones
GOOGLE_REVISION_WORKSHEET_NAME=Revision
GOOGLE_ROUTINE_SHEET_NAME=Rutinas
GOOGLE_ROUTINE_EXERCISES_SPREADSHEET_ID=
GOOGLE_ROUTINE_LOGS_SPREADSHEET_ID=
GOOGLE_ROUTINE_EXERCISES_WORKSHEET_NAME=Ejercicios
GOOGLE_ROUTINE_LOGS_WORKSHEET_NAME=Registro
GOOGLE_PEAK_MODE_SPREADSHEET_ID=
GOOGLE_PEAK_MODE_SHEET_NAME=ModoPico
GOOGLE_PEAK_MODE_WORKSHEET_NAME=Registro diario
GOOGLE_ACHIEVEMENTS_SPREADSHEET_ID=
GOOGLE_ACHIEVEMENTS_SHEET_NAME=Logros
GOOGLE_ACHIEVEMENTS_MARKS_WORKSHEET_NAME=Marcas
GOOGLE_ACHIEVEMENTS_GOALS_WORKSHEET_NAME=Objetivos
GOOGLE_DRIVE_ROOT_FOLDER_ID=1G-QgvfDD-dqMPzjuaA71ii7t6aWn_prX
GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID=1B9yxdQztuuyzTeQrRB-JOP58vHCJ5Mmf
GOOGLE_NUTRITION_MANAGEMENT_SPREADSHEET_ID=
GOOGLE_NUTRITION_MANAGEMENT_SHEET_NAME=Gestion nutricional
GOOGLE_COMPETITIONS_CALENDAR_ID=

APP_BASE_URL=http://localhost:3000
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
PASSWORD_RESET_TTL_MINUTES=30

SESSION_SECRET=pon-un-secreto-largo-y-aleatorio
SESSION_TTL_HOURS=24
ALLOW_PLAINTEXT_PASSWORDS=false
ADMIN_MIGRATION_TOKEN=token-seguro
MAX_UPLOAD_MB=8
```

## Service Account y permisos

1. Crea un proyecto en Google Cloud.
2. Habilita:
   - Google Sheets API
   - Google Drive API
3. Crea una Service Account y descarga credenciales JSON.
4. Comparte con el email de la service account:
   - Spreadsheet `Users`
   - Spreadsheet `Preguntas`
- Spreadsheet `Revisiones`
- Spreadsheet `Rutinas` (solo si usas modo por nombre)
- Spreadsheet de catalogo de ejercicios (si usas `GOOGLE_ROUTINE_EXERCISES_SPREADSHEET_ID`)
- Spreadsheet de registros de rutina (si usas `GOOGLE_ROUTINE_LOGS_SPREADSHEET_ID`)
- Carpeta de Drive con id `1G-QgvfDD-dqMPzjuaA71ii7t6aWn_prX`
- Carpeta de Drive de planes nutricionales con id `1B9yxdQztuuyzTeQrRB-JOP58vHCJ5Mmf`
- Google Calendar de competiciones (`GOOGLE_COMPETITIONS_CALENDAR_ID`) compartido con la service account como editor
5. Asigna permisos de editor.

## Ejecutar en local

```bash
npm install
npm run dev
```

App:

- Login: `http://localhost:3000/login`
- Dashboard: `http://localhost:3000/dashboard`
- Herramientas: `http://localhost:3000/tools`

## Flujo funcional

- Login valida `Usuario` + `contrasena` del sheet `Users`.
- Modo compatibilidad plaintext solo si `ALLOW_PLAINTEXT_PASSWORDS=true`.
- Si la contrasena no esta en bcrypt (primer acceso), se fuerza cambio de contrasena.
- Al completar el cambio, se guarda hash bcrypt en la misma fila del sheet `Users`.
- La hoja `Users` puede incluir columna `email` (o `correo`/`mail`) para recuperacion.
- Restablecer contrasena:
  - Formulario en `/password/forgot` (usuario o email)
  - Envio de enlace por email con token firmado y expiracion (`PASSWORD_RESET_TTL_MINUTES`)
  - Cambio final en `/password/reset` pidiendo la nueva contrasena dos veces
- Boton `Nueva revision` abre un wizard con este orden: peso medio semanal y pasos (los unicos fijos), seguidos por las preguntas del spreadsheet `Preguntas`, en el orden de sus filas.
  - Todo el contenido editable, incluidas las 11 preguntas importadas del PDF, se lee de la primera pestaña del Sheet: columna A = pregunta, B = texto de ayuda, C = tipo (`texto` o `ciclo_menstrual`). Los cambios se reflejan al volver a cargar el formulario tras una cache de hasta 5 minutos, sin desplegar codigo.
  - El Sheet actual no tiene fila de encabezados para conservar compatibilidad. Las notas de A1, B1 y C1 explican cada columna, y C tiene un desplegable de tipos. La app tambien admite un encabezado opcional `Pregunta | Ayuda | Tipo`.
  - Las preguntas existentes que solo tienen columna A siguen funcionando como preguntas de texto; las medidas corporales mantienen su tratamiento numerico opcional.
  - La pregunta marcada como `ciclo_menstrual` solo aparece si el perfil en `Users` tiene sexo mujer/femenino/female. Si el sexo no esta definido, no se muestra. Se puede editar su titulo y ayuda sin perder el calendario: la app usa el tipo de la columna C, no el texto, para reconocerla.
  - Incluye selector de fase y un calendario compartido: inicio en rosa, fin previsto en violeta y proxima menstruacion opcional en ambar. Permite indicar fechas desconocidas o que no aplica.
  - La respuesta del ciclo se guarda como texto legible con fase, dia del ciclo, estado, fechas y observaciones en el mismo registro de revisiones.
- Guardado en `Revisiones` / worksheet `Revision`:
  - `Nombre | Fecha | Telegram | Pregunta | Respuesta`
- Fotos:
  - subida al backend
  - almacenamiento en Drive en `/Fotos/{NombreUsuario}`
  - permiso `anyone reader`
  - se guarda URL publica en `Respuesta`
- Planes nutricionales:
  - lista de PDFs desde Drive en la carpeta configurada (`GOOGLE_NUTRITION_PLANS_ROOT_FOLDER_ID`)
  - busqueda por subcarpeta de usuario (`Usuario`) dentro de la carpeta raiz de planes
  - miniatura, visualizacion en modal y descarga desde la web
- Herramientas admin > Gestion nutricional:
  - crea planes dinamicos por atleta usando usuarios existentes
  - guarda borradores en Google Sheets (`Gestion nutricional` por defecto)
  - Observaciones, Suplementacion y Recomendaciones tienen su propia opcion `Copiar de otro usuario`: permite elegir usuario y plan de origen, ver las entradas y sustituir solo ese apartado. La copia mantiene el orden, respeta el limite de 3000 caracteres y entra en la recuperacion de borradores y el autoguardado habituales. Los planes publicados siguen siendo de solo lectura.
  - el catalogo de alimentos usa valores por 100 g: proteinas, carbohidratos, grasas, sodio y agua
  - cada alimento prescrito guarda snapshot nutricional para proteger planes historicos
  - cada alternativa admite de 1 a 5 alimentos desde `Anadir alimento a la alternativa`: forman una sola opcion, con cantidades editables y nutrientes totales conjuntos
  - al anadir o quitar un componente, o cambiar la cantidad de referencia, reparte las kcal a partes iguales (1/N) antes de redondear cada cantidad al multiplo de 5 g/ml o de 0,25 unidades/raciones mas cercano
  - las alternativas combinadas se conservan en borradores, autoguardado, recuperacion y planes publicados, incluyendo las alternativas dobles anteriores; en el PDF y la vista del atleta se muestran juntos todos sus alimentos y cantidades
  - el PDF incluye un indice de bloques numerados con paginas reales, enlaces a las secciones y regreso al indice desde el pie de pagina
  - los menus siguen una estructura de opciones en paneles: cantidades delante del alimento, alternativas separadas con `/` y combinaciones entre parentesis con `+`; mantiene los macros opcionales de cada alimento o alternativa en cuadros de colores
  - usa paginas apaisadas uniformes de 960 x 540 puntos, con hasta tres opciones en paralelo o cuatro opciones breves en una distribucion de 2 x 2; los menus y notas extensos continuan en nuevas paginas sin recortes ni reducciones de letra
  - el resumen inicial del PDF muestra una tabla estrecha con Menu, Opciones y Alimentos, sin columna de estado
  - genera una previsualizacion PDF sin publicarla
  - al confirmar/publicar sube el PDF a Drive para que aparezca en `/nutrition-plans`
- Historico:
  - parsea enlaces directos y formulas `=IMAGE("...")`
  - filtros por fecha y busqueda por texto
  - galeria con lightbox animado
- Herramientas > Gestion de rutina:
  - catalogo base de 100 ejercicios agrupados por grupo muscular (editable desde Google Sheets)
  - planificador por dias con repeticiones, peso y notas
  - boton Registro que guarda la sesion en Google Sheets por usuario
  - historico y graficas de evolucion en peso y repeticiones por ejercicio
- Herramientas > Logros:
  - registro de marcas maximas en sentadilla, press de banca y peso muerto
  - objetivos por ejercicio con fecha objetivo
  - grafica comparativa entre marcas logradas y objetivos
- Herramientas > Competiciones:
  - calendario para registrar fecha de competicion, nombre, ubicacion y descripcion
  - registro automatico en Google Calendar
  - modo diablo (interfaz rojiza + aviso fijo) cuando falta 1 semana o menos para competir

## Script de migracion de contrasenas

Ruta script: `admin/migrate-passwords.ts`

Ejecutar:

```bash
npm run admin:migrate-passwords
```

Comportamiento:

- Lee sheet `Users`
- Si `contrasena` no esta en bcrypt, hashea con bcrypt(12)
- Sobrescribe la misma celda en la columna `contrasena`

Tambien existe endpoint protegido:

`POST /api/admin/migrate-passwords` con header `x-admin-token: <ADMIN_MIGRATION_TOKEN>`.

## Seed de hojas de rutinas

Para volcar automaticamente el catalogo base de 100 ejercicios y preparar cabeceras en registros:

```bash
npm run admin:seed-routine-sheets
```

Requiere definir en entorno:

- `GOOGLE_ROUTINE_EXERCISES_SPREADSHEET_ID`
- `GOOGLE_ROUTINE_LOGS_SPREADSHEET_ID`

## Tests

```bash
npm run test:run
```

Incluye unit tests para:

- parseo de formula `IMAGE()`
- auth bcrypt + toggle plaintext
- escritura en Sheets con mock

## Despliegue en Vercel

### Recuperacion de borradores nutricionales

El editor conserva automaticamente los cambios pendientes en el almacenamiento
local del navegador, separados por administrador, plan y sesion de edicion. Al
volver a la herramienta, ofrece recuperar o descartar las copias pendientes. La
copia recuperada se sustituye por una copia de la sesion activa, que se elimina
cuando el servidor confirma el guardado. Un fallo al guardar nunca debe borrar
una copia mas reciente ni sustituir cambios hechos durante la solicitud.

Los planes en revision se guardan automaticamente en el servidor cada 30 segundos
si hay cambios pendientes. El temporizador no se reinicia mientras se escribe y
comparte la proteccion contra solicitudes simultaneas con el guardado manual.
No guarda durante una carga o publicacion, ni modifica planes publicados. Si
Google falla, conserva la copia local y reintenta en el siguiente intervalo sin
repetir el mismo aviso continuamente. Los campos incompletos se mantienen en la
copia local hasta que el plan sea valido para guardar.

Esta proteccion funciona en Vercel sin escribir archivos temporales en la funcion.
Solo esta disponible en el mismo navegador y origen; borrar sus datos elimina las
copias locales. Los botones de descargar e importar permiten conservar un archivo
JSON o trasladarlo a otro dispositivo. Si el navegador bloquea el almacenamiento
o se queda sin espacio, el editor avisa para descargar una copia.

El PDF de revision se genera desde el borrador del editor sin exigir un guardado
previo en Google. La publicacion sigue requiriendo guardar el plan. Si fallan los
datos complementarios del PDF, se genera el contenido principal y se muestra un
aviso. El guardado de resumen, comidas y alimentos usa una unica transaccion de
Sheets; Drive y Sheets siguen siendo servicios independientes al publicar.

Los errores de guardado se registran con un codigo: `INVALID_PLAN`,
`GOOGLE_RATE_LIMIT`, `GOOGLE_UNAVAILABLE` o `SAVE_FAILED`. Para diagnosticar un
incidente, buscar `Failed to save nutrition plan` o `Invalid nutrition plan save
payload` en los logs de Vercel y correlacionar `planId`, hora y codigo.

### Publicar la aplicacion

1. Sube repo a GitHub.
2. Importa proyecto en Vercel.
3. Configura al menos `SESSION_SECRET` y las credenciales de Google (env vars o `credentials.json`).
4. Deploy.
5. Verifica que la service account siga compartida en Sheets/Drive.

## Herramienta Making Weight

El administrador accede desde Herramientas > Making Weight, al nivel de Finanzas
y Gestión nutricional. Permite buscar un atleta y gestionar su preparación.
Perfil 360 muestra únicamente el Resumen y un enlace a la herramienta con ese
atleta y competición seleccionados. La herramienta trabaja con seis apartados:
Resumen, Competición, Evaluación inicial, Protocolos, Seguimiento y Recetario.

El Resumen contiene siete mediciones: primer día frente al actual, ayunas frente
al registro anterior, noche frente al registro anterior, ayunas de hoy menos
precama de ayer, media de pasos de los últimos siete días, distancia a la categoría
y días hasta la competición (no hasta el pesaje). Debajo muestra kcal y macros
del plan guardado más recientemente, con su estado y enlace al plan concreto
en Gestión nutricional. Los totales usan la primera opción de cada comida incluida.
La gráfica combina líneas de peso en ayunas/precama con columnas de pasos al fondo
y dos escalas independientes. Incluye los registros disponibles desde el inicio.

En escritorio, el bloque superior reserva un tercio al resumen de la competición
y dos tercios a las siete mediciones. Incluye un icono de estado con motivo:
verde, atención o peligro, usando los umbrales existentes de exceso sobre categoría
y días al pesaje. Si falta información o el peso tiene más de dos días, solicita
actualizar los datos en vez de mostrar verde. El día del pesaje, superar el límite
se marca como objetivo en peligro. El plan nutricional y la gráfica ocupan todo
el ancho debajo de este bloque; en móvil las columnas se apilan.

En Seguimiento, la tabla precede a siete tarjetas de gráficas: ayunas, noche,
pasos, agua, calidad del sueño, estrés y hambre. Siempre se muestran los registros
desde el inicio del corte, sin selector de periodo. Los pesos muestran su diferencia
con la medición válida anterior de la misma columna.
Verde significa reducir el exceso sobre categoría y rojo aumentarlo;
dentro de categoría se usa un indicador neutro. Los títulos omiten las escalas
entre paréntesis y las raciones, conservando kg, L y h.
Los dos pesos del formulario Titán/Diablo son opcionales: se guardan vacíos,
se muestran como «-» y cortan la línea de la gráfica sin interpolar ni dibujar cero.
Las disponibilidades de cocina, sauna, supermercado y bañera se pueden elegir
al crear la competición y se guardan en su protocolo; también se pueden editar
después en el contexto de la competición.

- Registrar o editar la competición conserva el calendario existente. El inicio
  personalizado del seguimiento y la desactivación se guardan en las propiedades
  privadas del evento y se aplican al acceso real del formulario Titán/Diablo.
  Sin personalización se mantienen las ventanas de 21 y 7 días, referidas al pesaje.
- La Evaluación inicial muestra todas las respuestas de la última revisión y el
  último plan publicado, recuperando la versión enviada aunque exista un borrador
  posterior. Las preparaciones nuevas toman su fecha y peso inicial de esa revisión;
  los inicios ya guardados se conservan y pueden actualizarse explícitamente con
  «Usar última revisión como inicio». Si falta el peso en la última revisión, queda
  sin datos: no se mezcla con una revisión anterior. El protocolo conserva logística,
  federación, ventana de recuperación, objetivo D-7, ritmo previsto y respuesta menstrual.
- Se puede vincular un plan nutricional del atleta. Al guardar se captura una
  referencia de sus kcal, macros, fibra y sodio; los cambios posteriores del plan
  no alteran esa referencia histórica. Actualizarla exige la acción explícita del
  editor. Las cantidades de agua bebida se registran aparte del agua de alimentos.
- En perfiles femeninos, Evaluación inicial incluye un calendario menstrual por
  mes, con detalle seleccionable de fases estimadas, pesos registrados y observaciones.
  Destaca D-7 a D-1, la competición y el pesaje por separado; avisa cuando coinciden
  con los últimos siete días del ciclo estimado o los dos primeros del sangrado.
  Es un recordatorio de posible retención, no una predicción de kilos ni un ajuste
  de dieta, categoría o deshidratación. Requiere seguimiento activo, regularidad
  confirmada, inicio reciente y duración habitual
  del ciclo. No se solicita duración del sangrado ni se estima su fin: se señala
  el inicio en el día 1 y la fase folicular puede incluir días de sangrado.
  Los valores antiguos de duración se conservan por compatibilidad y no intervienen
  en el cálculo. Usa una aproximación ovulatoria de duración del ciclo menos
  14 días (ventana orientativa de ±1), limitada a ciclos de 21–35 días sin solapamiento
  y a tres ciclos desde el inicio comunicado. No estima hacia atrás, con datos
  desactualizados, ciclos irregulares o ausencia de menstruación. Se ha eliminado
  el campo de anticoncepción hormonal. El calendario solo aparece en atletas mujeres.
  Los protocolos antiguos conservan notas e historial y requieren completar los nuevos
  datos; se guardan mediante «Guardar protocolo» y no se exponen al atleta.
  Referencias: [peso y agua corporal](https://pubmed.ncbi.nlm.nih.gov/37395124/),
  [retención percibida](https://pmc.ncbi.nlm.nih.gov/articles/PMC3154522/) y
  [consenso de seguimiento en deporte](https://pmc.ncbi.nlm.nih.gov/articles/PMC12458775/).
- Cada escenario tiene criterios, objetivos nutricionales, acción y recuperación
  privados. El administrador marca qué escenarios puede ver el atleta. Este ve
  sus indicaciones, fechas y si es el protocolo activo o una alternativa compartida.
  Los escenarios antiguos sin selección explícita quedan ocultos. Las recetas pueden copiar ingredientes de las comidas
  vinculadas, asociarse a un escenario y compartirse individualmente. Una receta
  asociada solo es visible si también lo es su escenario.
  Cada plato admite una imagen JPG, PNG o WebP de hasta 5 MB y 25 megapíxeles,
  normalizada a JPEG sin metadatos. Se almacena en Drive privado y solo se entrega
  al administrador o al atleta propietario cuando la receta está compartida.
- En Recetario, «Exportar recetario a PDF» descarga todas las recetas del editor,
  incluidos los cambios sin guardar, sin modificar el protocolo. Usa el formato
  horizontal, colores, logotipo y tipografía de los PDF nutricionales actuales,
  con índice navegable, ingredientes, preparación, escenario y fotografía del plato. La exportación
  requiere sesión de administrador y comprueba la competición del atleta.
- En Protocolos, cada escenario permite crear una alternativa desde la dieta base
  (por defecto, el último plan enviado). El editor integrado permite cambiar cantidades,
  añadir/quitar alimentos del catálogo y comidas, conservar opciones y alternativas,
  y comparar sus kcal/macros con la base. Se guarda como un plan independiente en
  revisión con identificadores nuevos, mediante una única transacción de Sheets.
  El plan base conserva su contenido y publicación. La dieta del escenario puede
  volver a editarse aquí mientras esté en revisión; guardar actualiza sus objetivos.
  El vínculo con el escenario se conserva con «Guardar protocolo». Activar un
  escenario no publica su dieta: la publicación se realiza en Gestión nutricional.
- El atleta accede desde Dashboard > Making Weight (`/tools/making-weight`) a sus
  indicaciones y recetas, con la cabecera habitual, navegación, nombre y cierre de sesión.
  También dispone de siete gráficas: ayunas, noche, pasos, agua, calidad del sueño,
  estrés y hambre. La API entrega solo las mediciones de su sesión desde el inicio
  del corte hasta hoy (o el pesaje si ya pasó), sin selector de periodo. Si no se
  definió el inicio del corte, utiliza el inicio del seguimiento de la competición
  o los 21 días previos al pesaje. Los valores ausentes se conservan como huecos.
  Se ha retirado el cuestionario de dieta; la información
  procede de las revisiones y del plan publicado. No recibe notas clínicas,
  objetivos de escenarios, comparaciones nutricionales ni análisis menstrual.
- El nutricionista puede corregir registros diarios y respuestas de revisiones.
  Las correcciones actualizan sus fuentes originales e invalidan las cachés de
  Perfil 360, energía y alertas. Las imágenes quedan fuera de este editor.

### Criterios de cálculo

El ritmo se autocompleta como `((peso actual − objetivo) / peso actual × 100) /
(días hasta el pesaje / 7)`, sin pérdidas pendientes por debajo del objetivo.
Si faltan datos o ya llegó el pesaje, queda sin cálculo. El nutricionista puede
introducir un porcentaje manual, que se conserva al guardar, o volver al cálculo
automático. Es una referencia matemática; no prescribe un ritmo de pérdida seguro.

El peso actual es la medición válida más reciente; en igualdad de fecha se
prioriza ayunas. Una respuesta de peso objetivo no se interpreta como medición.
Estar por debajo del límite de categoría no genera un corte de peso pendiente.
La pérdida nocturna usa la noche anterior menos las ayunas del día siguiente;
no se calcula si falta uno de esos registros. Las medias excluyen valores
faltantes, conservan ceros realmente registrados y cuentan días únicos. Para
comparar dos medias semanales se requieren al menos tres pesos por semana.
Los objetivos y las decisiones nutricionales siempre los establece el profesional. Los cortes pasados se
consultan con fecha de referencia en el pesaje.

El diseño distingue el descenso previo del peso, el pesaje y la recuperación,
con horarios configurables por federación. No genera pautas automáticas de
restricción de agua/sodio ni interpreta una fase menstrual como diagnóstico.
Referencias de diseño: [guías AIS de making weight](https://www.ausport.gov.au/ais/position_statements/making-weight-in-weight-category-sports)
y [reglamento técnico IPF](https://www.powerlifting.sport/rules/codes/info/technical-rules).

### Persistencia y permisos

La pestaña `MakingWeight` se crea de forma diferida en el spreadsheet ya utilizado
por Gestión nutricional. No requiere variables de entorno nuevas. Guarda una
fila por atleta y competición: identificador, usuario, competición, protocolo
JSON, fecha de modificación y editor. Las entradas usan `RAW` y se validan con
Zod, incluyendo fechas reales, límites, referencias entre escenarios y recetas,
propiedad de competición/plan y tamaño máximo del documento.

Las rutas admin están protegidas por `requireAdminSession`; la ruta del atleta
resuelve exclusivamente su usuario de sesión y usa una lista explícita de campos
públicos. El guardado del protocolo comprueba la versión previamente leída y
serializa escrituras concurrentes de la misma competición dentro del proceso.
Google Sheets no ofrece una transacción CAS entre instancias; este mecanismo
no equivale a un bloqueo distribuido. La interfaz conserva el borrador cuando
falla el guardado y avisa al cerrar con cambios pendientes.

Pruebas específicas: `making-weight`, `making-weight-plan`, `making-weight-route`,
`making-weight-ui`, `making-weight-storage` y `competition-mode`.
