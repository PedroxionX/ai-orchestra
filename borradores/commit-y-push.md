+++
formato = 1
nombre = "commit-y-push"
descripcion = "Guardar cada parte, subirla si quiero, y seguir si la apruebo"
proposito = "instrucciones"

[opciones.subir]
etiqueta = "También subir (push)"
tipo = "si_no"
inicial = true
frase = """
Después de cada commit, haz push:

- Si el repositorio remoto tiene cambios nuevos, intégralos primero. Si chocan con los tuyos, avísame.
- No fuerces el push ni reescribas el historial.
- Confirma que llegó."""
+++

Al cerrar cada parte haz commit, sin pedirme permiso cada vez. No subas nada que no te pida aquí. Si las reglas del proyecto dicen otra cosa, como no subir, mandan ellas y me lo dices.

- Antes, corre las pruebas. Si algo falla, no hagas el commit: dime qué pasó.
- Revisa qué archivos van. No incluyas contraseñas, llaves, datos personales ni archivos ajenos al cambio.
- Un commit por cambio completo, con un mensaje que diga qué cambió y por qué, en el mismo estilo y con el mismo autor que los anteriores.
- Dime qué commit es.

{{subir}}

Después enséñame la parte. Si la apruebo, continúa con la siguiente sin volver a preguntar.
