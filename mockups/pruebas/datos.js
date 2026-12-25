"use strict";
/* El hotel de examples/central-reservas-mirador, con más pruebas de las que trae. Las corridas son inventadas.
   Cada prueba dice qué salió en cada corrida: p pasó, f falló, s se saltó. */
const R = "servicios/reservas", T = "servicios/tarifas", W = "web";
const ORDEN = { [R]: "./gradlew test", [T]: "pytest", [W]: "npm test", scripts: "" };
const SALE = { [R]: "el XML que deja Gradle", [T]: "el XML que deja pytest", [W]: "el XML que deja Node" };

const CORRIDAS = [
  { id: 0, day: "Ayer", time: "16:10", date: "2026-12-24", folder: R, changed: ["ReservaServiceTest.java"] },
  { id: 1, day: "Ayer", time: "16:24", date: "2026-12-24", folder: R, changed: ["ReservaService.java"] },
  { id: 2, day: "Ayer", time: "16:52", date: "2026-12-24", folder: T, changed: [] },
  { id: 3, day: "Ayer", time: "17:08", date: "2026-12-24", folder: W, changed: [] },
  { id: 3.5, day: "Hoy", time: "8:57", date: "2026-12-25", folder: R, changed: ["ReservaServiceTest.java"], broken: "ReservaServiceTest.java:31: error: cannot find symbol\n    assertEquals(1, r.nochesCobradas());\n                     ^\n  symbol: method nochesCobradas()" },
  { id: 4, day: "Hoy", time: "9:05", date: "2026-12-25", folder: R, changed: ["ReservaService.java"] },
  { id: 5, day: "Hoy", time: "9:21", date: "2026-12-25", folder: R, changed: ["PoliticaDeCancelacion.java"] },
  { id: 6, day: "Hoy", time: "9:48", date: "2026-12-25", folder: T, changed: ["test_calculadora_de_tarifas.py"] },
  { id: 7, day: "Hoy", time: "10:02", date: "2026-12-25", folder: W, changed: ["disponibilidad.test.ts"] },
  { id: 8, day: "Hoy", time: "10:20", date: "2026-12-25", folder: T, changed: ["calculadora_de_tarifas.py"] },
];

const ARCHIVOS = [
  { path: `${T}/test_calculadora_de_tarifas.py`, folder: T, lang: "Py", tone: "blue", covers: ["calculadora_de_tarifas.py"], tests: [
    { name: "test_cobra_por_noche", res: { 2: "p", 6: "p", 8: "f" }, line: 12, said: "E  assert 0.0 == 2400.0\nE   +  where 0.0 = calcular(3)", code: [[10, "def test_cobra_por_noche():"], [11, '    media = CalculadoraDeTarifas("media")'], [12, "    assert media.calcular(3) == 2400.0"]] },
    { name: "test_sube_30_por_ciento_en_temporada_alta", res: { 6: "f", 8: "f" }, line: 18, said: "E  assert 0.0 == 1040.0\nE   +  where 0.0 = calcular(1)", code: [[16, "def test_sube_30_por_ciento_en_temporada_alta():"], [17, '    alta = CalculadoraDeTarifas("alta")'], [18, "    assert alta.calcular(1) == 1040.0"]] },
    { name: "test_redondea", res: { 6: "p", 8: "p" }, line: 5, code: [[4, "def test_redondea():"], [5, "    assert True"]] },
    { name: "test_el_impuesto_va_al_final", res: { 2: "p", 6: "p", 8: "p" }, line: 23, code: [[22, "def test_el_impuesto_va_al_final():"], [23, "    assert CalculadoraDeTarifas.impuesto == 0.16"]] },
  ] },
  { path: `${W}/src/disponibilidad.test.ts`, folder: W, lang: "TS", tone: "blue", covers: ["disponibilidad.ts"], tests: [
    { name: "no enseña cuartos ocupados", res: { 7: "f" }, line: 14, said: "Expected values to be strictly deep-equal:\n+ actual - expected\n  [\n+   '101',\n    '102'\n  ]", code: [[12, 'test("no enseña cuartos ocupados", () => {'], [13, '  const tablero = con({ numero: "101", libre: false }, { numero: "102", libre: true });'], [14, '  assert.deepEqual(numeros(tablero.buscar("")), ["102"]);'], [15, "});"]] },
    { name: "busca", res: { 3: "p", 7: "p" }, line: 5, code: [[4, 'test("busca", () => {'], [5, '  assert.deepEqual(numeros(tablero.buscar("10")), ["101", "102"]);'], [6, "});"]] },
    { name: "ordena por número", res: { 3: "p", 7: "p" }, line: 9, code: [[8, 'test("ordena por número", () => {'], [9, '  assert.deepEqual(numeros(tablero.buscar("")), ["101", "102", "201"]);'], [10, "});"]] },
  ] },
  { path: `${R}/src/test/java/mx/mirador/reservas/ReservaServiceTest.java`, folder: R, lang: "Jv", tone: "red", covers: ["ReservaService.java"], tests: [
    { name: "cancelarTardeCobraUnaNoche", res: { 4: "f", 5: "p" }, line: 31, code: [[29, "void cancelarTardeCobraUnaNoche() {"], [30, '    Reembolso r = servicio.cancelar(tarde.id(), "Cambio de planes");'], [31, "    assertEquals(1, r.nochesCobradas());"], [32, "}"]] },
    { name: "cancelaSinCargo", res: { 0: "f", 1: "p", 4: "p", 5: "p" }, line: 24, code: [[22, "void cancelaSinCargo() {"], [23, '    Reembolso r = servicio.cancelar(aTiempo.id(), "Cambio de planes");'], [24, "    assertEquals(0, r.nochesCobradas());"], [25, "}"]] },
    { name: "creaLaReservaConSusFechas", res: { 0: "p", 1: "p", 4: "p", 5: "p" }, line: 12, code: [[10, "void creaLaReservaConSusFechas() {"], [11, "    Reserva r = servicio.crear(tresNoches);"], [12, "    assertEquals(3, r.noches());"], [13, "}"]] },
    { name: "noCreaEnUnCuartoOcupado", res: { 0: "p", 1: "p", 4: "p", 5: "p" }, line: 18, code: [[17, "void noCreaEnUnCuartoOcupado() {"], [18, "    assertThrows(CuartoOcupado.class, () -> servicio.crear(ocupado));"], [19, "}"]] },
  ] },
  { path: `${R}/src/test/java/mx/mirador/reservas/PoliticaDeCancelacionTest.java`, folder: R, lang: "Jv", tone: "red", covers: ["PoliticaDeCancelacion.java"], tests: [
    { name: "elPlazoSonDosDias", res: { 0: "p", 1: "p", 4: "p", 5: "p" }, line: 9, code: [[8, "void elPlazoSonDosDias() {"], [9, "    assertEquals(48, politica.plazoEnHoras());"], [10, "}"]] },
    { name: "elPlazoUsaLaHoraDelHotel", res: { 0: "s", 1: "s", 4: "s", 5: "s" }, line: 15, code: [[13, '@Disabled("Falta decidir el horario de verano")'], [14, "void elPlazoUsaLaHoraDelHotel() {"], [15, "    assertEquals(HOTEL, politica.zona());"], [16, "}"]] },
  ] },
];
const FUENTES = [
  [R, "Jv", "red", ["ReservaService.java", "PoliticaDeCancelacion.java", "Reserva.java", "ServicioBase.java", "Cancelable.java"]],
  [T, "Py", "blue", ["calculadora_de_tarifas.py", "modelos.py"]],
  [W, "TS", "blue", ["disponibilidad.ts", "Calendario.tsx"]],
];

/* Los cambios que se construyen con pruebas. `test` los une con su prueba; el paso sale de sus corridas. */
const CAMBIOS = [
  { id: "alta", kind: "nuevo", text: "En temporada alta, la noche cuesta 30 % más", test: "test_sube_30_por_ciento_en_temporada_alta", folder: T, code: "calculadora_de_tarifas.py", broke: "test_cobra_por_noche" },
  { id: "ocupados", kind: "falla", text: "Al buscar salen cuartos ocupados", test: "no enseña cuartos ocupados", folder: W, code: "disponibilidad.ts" },
  { id: "tarde", kind: "nuevo", text: "Cancelar tarde cobra una noche", test: "cancelarTardeCobraUnaNoche", folder: R, code: "PoliticaDeCancelacion.java" },
  { id: "centavos", kind: "nuevo", text: "Los precios se redondean a centavos", test: "test_redondea", folder: T, code: "calculadora_de_tarifas.py" },
  { id: "aviso", kind: "nuevo", text: "Avisar al huésped cuando se cancela su reserva", folder: R, code: "ReservaService.java" },
  { id: "cargo", kind: "nuevo", text: "Cancelar con más de 48 horas no cobra nada", test: "cancelaSinCargo", folder: R, code: "ReservaService.java", tidy: 4 },
];
const CAMBIADOS = { [T]: ["calculadora_de_tarifas.py", "modelos.py"], [R]: ["ReservaService.java"] };

const PIEZAS = {
  tdd: { purpose: "instrucciones", about: "Construir y depurar con pruebas primero", text: "Trabaja con pruebas primero, un cambio a la vez:\n1. Escribe una prueba que diga qué debe pasar. Córrela y comprueba que falla por eso, no por un error al escribirla.\n2. Haz lo mínimo para que pase, sin cambiar la prueba.\n3. Ordena el código sin cambiar lo que hace. Las pruebas siguen pasando.\n\nPara depurar, la primera prueba repite la falla. No corrijas nada antes de verla fallar.\nCada vez que corras las pruebas, guarda el reporte. `ai-orchestra tests` dice cómo." },
  sdd: { purpose: "instrucciones", about: "Construir y depurar con la spec por delante", text: "La spec manda. Antes de cambiar código, lee qué dice sobre esto.\n- Para construir, haz solo lo que la spec pide. Si falta algo, pregúntame y anótalo ahí primero.\n- Para depurar, compara lo que pasa con lo que dice la spec. Si el código no la cumple, corrige el código. Si la spec está mal o no lo dice, corrígela conmigo antes." },
  limites: { purpose: "restricciones", about: "Qué no se toca y qué hacer con las ideas extra", text: "Haz lo que pido y nada más. Si se te ocurre algo extra, proponlo aparte.\n\nSi dudas entre dos caminos, muéstrame ambos con su costo y tu recomendación." },
};

const ESCENAS = {
  fallas: ["Con fallas", "central-reservas-mirador"],
  bien: ["Todo pasa, con 322 pruebas", "ai-orchestra"],
  primera: ["La primera vez que se corren", "central-reservas-mirador"],
  viejo: ["El reporte ya es viejo", "central-reservas-mirador"],
  falta: ["Sin reporte todavía", "central-reservas-mirador"],
  nada: ["Sin pruebas", "faro-de-niebla"],
};
