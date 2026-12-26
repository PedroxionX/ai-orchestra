"use strict";
/* Lo que en la aplicación sería configuración: tecnologías, combinaciones y lo que se sabe de cada una.
   Los datos se leyeron en la documentación oficial en la fecha que dicen. Lo que no se pudo confirmar no está: sale como «sin dato». */
const REVISADO = "2026-12-25";

const TIPOS = {
  pagina: ["Página", "una página", "globe"],
  escritorio: ["Aplicación de escritorio", "una aplicación de escritorio", "monitor"],
  telefono: ["Aplicación de teléfono", "una aplicación de teléfono", "smartphone"],
  comando: ["Comando de terminal", "un comando de terminal", "terminal"],
  servidor: ["Servidor", "un servidor", "server"],
  juego: ["Juego", "un juego", "gamepad-2"],
  otro: ["Otro", "otro tipo de proyecto", "shapes"],
};

/** Qué se decide en cada tipo. Lo que lleva «?» es opcional: se agrega solo si hace falta. */
const LLEVA = {
  pagina: "pantalla lenguaje servidor? datos? pruebas herramientas? navegadores",
  escritorio: "pantalla lenguaje servidor? datos? pruebas herramientas? sistemas procesadores minimos",
  telefono: "pantalla lenguaje servidor? datos? pruebas herramientas? telefonos minimos",
  comando: "lenguaje datos? pruebas herramientas? sistemas procesadores minimos",
  servidor: "lenguaje servidor datos? pruebas herramientas? sistemas procesadores",
  juego: "pantalla lenguaje datos? pruebas herramientas? sistemas telefonos? minimos",
  otro: "pantalla? lenguaje servidor? datos? pruebas herramientas? sistemas? navegadores? telefonos?",
};
const TRABAJO = "git licencia versiones idioma bitacora specs tdd piezas".split(" ");

const PARTES = {
  pantalla: { nombre: "Pantalla", icono: "app-window", sin: "Sin pantalla", agregar: "pantalla", tono: "blue" },
  lenguaje: { nombre: "Lenguaje", icono: "code-xml", tono: "orange" },
  servidor: { nombre: "Servidor", icono: "server", sin: "Sin servidor", agregar: "servidor", tono: "plum" },
  datos: { nombre: "Base de datos", icono: "database", sin: "Sin base de datos", agregar: "base de datos", tono: "ochre" },
  pruebas: { nombre: "Pruebas", icono: "flask-conical", tono: "green" },
  herramientas: { nombre: "Herramientas", icono: "hammer", sin: "Sin otras herramientas", agregar: "herramientas", varias: true, tono: "gray" },
  sistemas: { nombre: "Sistemas", icono: "monitor", sin: "Sin sistemas fijos", agregar: "sistemas", varias: true, tono: "blue" },
  procesadores: { nombre: "Procesadores", icono: "cpu", varias: true, tono: "gray" },
  navegadores: { nombre: "Navegadores", icono: "globe", sin: "Sin navegadores fijos", agregar: "navegadores", varias: true, tono: "blue" },
  telefonos: { nombre: "Teléfonos", icono: "smartphone", sin: "Sin teléfonos", agregar: "teléfonos", varias: true, tono: "blue" },
  minimos: { nombre: "Versiones mínimas", icono: "gauge", tono: "gray" },
  git: { nombre: "Git", icono: "git-branch", tono: "gray" },
  licencia: { nombre: "Licencia", icono: "scale", tono: "gray" },
  versiones: { nombre: "Versiones", icono: "tag", tono: "gray" },
  idioma: { nombre: "Idioma", icono: "languages", tono: "gray" },
  bitacora: { nombre: "Bitácora", icono: "notebook-text", tono: "gray" },
  specs: { nombre: "Spec Kit", icono: "clipboard-check", tono: "gray" },
  tdd: { nombre: "TDD", icono: "list-checks", tono: "gray" },
  piezas: { nombre: "Piezas", icono: "puzzle", sin: "Sin piezas", varias: true, tono: "gray" },
};

const OPCIONES = {
  pantalla: { pagina: ["HTML y CSS", "React", "Astro"], escritorio: ["Tauri 2", "Electron", "WinUI 3", "SwiftUI"], telefono: ["Jetpack Compose", "SwiftUI", "Flutter"], juego: ["Godot 4", "Unity"], otro: ["HTML y CSS", "Tauri 2", "Godot 4"] },
  lenguaje: { pagina: ["JavaScript", "TypeScript"], escritorio: ["Rust y TypeScript", "TypeScript", "C#", "Swift"], telefono: ["Kotlin", "Swift", "Dart"], comando: ["Rust", "Go", "Python"], servidor: ["Python", "TypeScript", "Go"], juego: ["GDScript", "C#"], otro: ["Python", "TypeScript", "Rust"] },
  servidor: { "*": ["FastAPI", "Express", "Axum"] },
  datos: { pagina: ["PostgreSQL", "SQLite"], servidor: ["PostgreSQL", "SQLite"], "*": ["SQLite", "Archivos JSON"] },
  pruebas: { pagina: ["Playwright", "Vitest"], escritorio: ["cargo test y Vitest", "Vitest", "xUnit"], telefono: ["JUnit"], comando: ["cargo test", "go test", "pytest"], servidor: ["pytest", "Vitest"], juego: ["GUT"], otro: ["pytest", "Vitest"] },
  herramientas: { pagina: ["Vite", "npm"], escritorio: ["Vite", "npm", "Cargo"], telefono: ["Gradle"], comando: ["Cargo", "uv"], servidor: ["Docker", "uv"], "*": ["Docker"] },
  sistemas: { "*": ["Linux", "Windows", "Mac"] },
  procesadores: { "*": ["x64", "arm64"] },
  navegadores: { "*": ["Chrome", "Firefox", "Safari", "Edge"] },
  telefonos: { "*": ["Android", "iPhone"] },
  git: { "*": ["Sí", "No"] },
  licencia: { "*": ["Ninguna por ahora", "MIT", "Apache 2.0", "GPL 3"] },
  versiones: { "*": ["Tres números, desde 0.1.0", "Por fecha", "Sin versiones"] },
  idioma: { "*": ["Español", "Inglés"] },
  bitacora: { "*": ["Sí", "No"] },
  specs: { "*": ["No", "Sí"] },
  tdd: { "*": ["No", "Sí"] },
  piezas: { "*": ["limites", "entrega-por-partes", "revision-visual"] },
};

const DE_INICIO = { git: "Sí", licencia: "Ninguna por ahora", versiones: "Tres números, desde 0.1.0", idioma: "Español", bitacora: "Sí", specs: "No", tdd: "No", piezas: ["limites", "entrega-por-partes"] };

/** Combinaciones ya hechas, para no empezar de cero. */
const COMBINACIONES = {
  sencilla: { tipo: "pagina", nombre: "Página sencilla", trata: "HTML, CSS y JavaScript, sin servidor", pone: { pantalla: "HTML y CSS", lenguaje: "JavaScript", servidor: "", datos: "", pruebas: "Playwright", herramientas: "", navegadores: ["Chrome", "Firefox", "Safari", "Edge"] } },
  cuentas: { tipo: "pagina", nombre: "Página con servidor", trata: "React, Express y PostgreSQL", pone: { pantalla: "React", lenguaje: "TypeScript", servidor: "Express", datos: "PostgreSQL", pruebas: "Vitest", herramientas: ["Vite", "npm"], navegadores: ["Chrome", "Firefox", "Safari", "Edge"] } },
  tauri: { tipo: "escritorio", nombre: "Escritorio, con sus datos", trata: "Tauri 2, Rust, TypeScript y SQLite", pone: { pantalla: "Tauri 2", lenguaje: "Rust y TypeScript", servidor: "", datos: "SQLite", pruebas: "cargo test y Vitest", herramientas: ["Vite", "npm", "Cargo"], sistemas: ["Linux", "Windows", "Mac"], procesadores: ["x64", "arm64"] } },
  electron: { tipo: "escritorio", nombre: "Escritorio, todo en TypeScript", trata: "Electron y SQLite", pone: { pantalla: "Electron", lenguaje: "TypeScript", servidor: "", datos: "SQLite", pruebas: "Vitest", herramientas: ["Vite", "npm"], sistemas: ["Linux", "Windows", "Mac"], procesadores: ["x64", "arm64"], minimos: { Windows: "10", Mac: "13" } } },
  android: { tipo: "telefono", nombre: "Teléfono Android", trata: "Jetpack Compose, Kotlin y SQLite", pone: { pantalla: "Jetpack Compose", lenguaje: "Kotlin", servidor: "", datos: "SQLite", pruebas: "JUnit", herramientas: ["Gradle"], telefonos: ["Android"] } },
  comando: { tipo: "comando", nombre: "Comando en Rust", trata: "Un solo programa, sin nada que instalar aparte", pone: { lenguaje: "Rust", datos: "", pruebas: "cargo test", herramientas: ["Cargo"], sistemas: ["Linux", "Windows", "Mac"], procesadores: ["x64", "arm64"] } },
  api: { tipo: "servidor", nombre: "Servidor con datos", trata: "Python, FastAPI y PostgreSQL", pone: { lenguaje: "Python", servidor: "FastAPI", datos: "PostgreSQL", pruebas: "pytest", herramientas: ["Docker"], sistemas: ["Linux"], procesadores: ["x64"] } },
  godot: { tipo: "juego", nombre: "Juego en Godot", trata: "Godot 4 y GDScript", pone: { pantalla: "Godot 4", lenguaje: "GDScript", datos: "", pruebas: "GUT", herramientas: "", sistemas: ["Linux", "Windows", "Mac"], telefonos: "" } },
};

/** Lo que se sabe de una tecnología. `solo`, `pide` y `minimos` son las reglas; `dato` es de dónde salen. */
const TECNOLOGIAS = {
  "Tauri 2": {
    razon: "La misma pantalla sirve en los tres sistemas.", va_con: "Rust y TypeScript", pide: "Rust", minimos: { Mac: "10.15" },
    dato: ["Pide Rust, y Mac 10.15 o más. En Linux usa webkit2gtk 4.1, que ya trae Ubuntu 22.04.", "v2.tauri.app/start/prerequisites y github.com/tauri-apps/tauri"],
    duda: ["Windows", "La versión mínima de Windows con Tauri 2: una página oficial dice 7 y otra dice 10."],
  },
  Electron: { razon: "La misma pantalla sirve en los tres sistemas, y todo va en un lenguaje.", va_con: "TypeScript", minimos: { Mac: "13", Windows: "10" }, dato: ["Pide Mac 13 o más y Windows 10 o más. En Linux, una versión que su distribución todavía mantenga.", "github.com/electron/electron"] },
  "WinUI 3": { razon: "Se ve y se siente como Windows.", va_con: "C#", solo: { sistemas: ["Windows"] }, minimos: { Windows: "10" }, dato: ["Es para aplicaciones de Windows, desde Windows 10, versión 1809.", "learn.microsoft.com/windows/apps/winui/winui3"] },
  "Jetpack Compose": { razon: "Es la forma de hoy de hacer pantallas en Android.", va_con: "Kotlin", pide: "Kotlin", dato: ["Solo funciona con clases escritas en Kotlin.", "developer.android.com/develop/ui/compose/setup"] },
  "Godot 4": { razon: "Un mismo juego se exporta a varios sistemas.", va_con: "GDScript", dato: ["Se exporta a Windows, Linux, Mac, Android, iPhone y la web.", "docs.godotengine.org/en/stable/tutorials/export"] },
  SQLite: { razon: "Los datos van en un solo archivo, sin instalar un servidor.", dato: ["El mismo archivo de datos se puede pasar de un sistema a otro.", "sqlite.org/different.html"] },
  SwiftUI: { va_con: "Swift" }, Flutter: { va_con: "Dart" },
  PostgreSQL: { razon: "Varias personas pueden escribir al mismo tiempo." }, "HTML y CSS": { razon: "Abre en cualquier navegador y no hay nada que compilar." },
  JavaScript: { razon: "Corre en el navegador sin instalar nada." }, "Rust y TypeScript": { razon: "Rust para los datos y los archivos; TypeScript para la pantalla." },
  Playwright: { razon: "Prueba la página como la usa una persona." },
};

/** Carpetas que ya existen, inventadas. */
const EXISTEN = { "~/proyectos/faro-de-niebla": 14, "~/proyectos/central-reservas-mirador": 212, "~/proyectos/taller-ronda": 86, "~/proyectos/pruebas-sueltas": 0 };
