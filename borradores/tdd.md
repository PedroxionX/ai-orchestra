+++
formato = 1
nombre = "tdd"
descripcion = "Construir y depurar con pruebas primero"
proposito = "instrucciones"
+++

Trabaja con pruebas primero, un cambio a la vez:
1. Escribe una prueba que diga qué debe pasar. Córrela y comprueba que falla por eso, no por un error al escribirla.
2. Haz lo mínimo para que pase, sin cambiar la prueba.
3. Ordena el código sin cambiar lo que hace. Las pruebas siguen pasando.

Para depurar, la primera prueba repite la falla. No corrijas nada antes de verla fallar.

Cada vez que corras las pruebas, guarda el reporte. `ai-orchestra tests` dice cómo.

Si `ai-orchestra scripts` dice que puedes correr uno de pruebas, `ai-orchestra run su-nombre` las corre y guarda el reporte solo. Si este encargo trae su propia línea para guardarlo, usa esa.
