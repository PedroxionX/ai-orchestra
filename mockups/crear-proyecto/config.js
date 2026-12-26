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

/** Las clases de parte que la aplicación conoce. Son una ayuda, no una obligación: una parte puede no tener ninguna y llamarse como sea. */
const ROLES = {
  pantalla: { nombre: "Pantalla", icono: "app-window", tono: "blue" },
  servidor: { nombre: "Servidor", icono: "server", tono: "plum" },
  lenguaje: { nombre: "Lenguaje", icono: "code-xml", tono: "orange", varias: true },
  datos: { nombre: "Base de datos", icono: "database", tono: "ochre" },
  pruebas: { nombre: "Pruebas", icono: "flask-conical", tono: "green", varias: true },
  herramientas: { nombre: "Herramientas", icono: "hammer", tono: "gray", varias: true },
  procesadores: { nombre: "Procesadores", icono: "cpu", tono: "gray", varias: true },
  sistema: { nombre: "Sistema", plural: "Sistemas", icono: "monitor", tono: "blue", lugar: true },
  telefono: { nombre: "Teléfono", plural: "Teléfonos", icono: "smartphone", tono: "blue", lugar: true },
  navegador: { nombre: "Navegador", plural: "Navegadores", icono: "globe", tono: "blue", lugar: true },
  lugar: { nombre: "Otro lugar", plural: "Otros lugares", icono: "package", tono: "blue", lugar: true },
};
const PROPIA = { nombre: "Parte propia", icono: "puzzle", tono: "red" };

/** Nombres que se reconocen al escribir. Estar aquí solo dice qué clase de parte es; lo que se sabe de cada una va en TECNOLOGIAS. */
const CATALOGO = {
  pantalla: ["HTML y CSS", "React", "Vue", "Svelte", "Angular", "Astro", "Next.js", "Tauri 2", "Electron", "WinUI 3", "SwiftUI", "Qt", "GTK", "Jetpack Compose", "Flutter", "React Native", "Godot 4", "Unity", "Unreal Engine"],
  servidor: ["FastAPI", "Django", "Flask", "Express", "Axum", "Rails", "Laravel", "Spring Boot", "ASP.NET Core"],
  lenguaje: ["JavaScript", "TypeScript", "Rust", "Python", "Go", "Kotlin", "Swift", "Dart", "C#", "C++", "C", "Java", "PHP", "Ruby", "Zig", "GDScript"],
  datos: ["SQLite", "PostgreSQL", "MySQL", "MariaDB", "MongoDB", "Redis", "DuckDB", "Archivos JSON"],
  pruebas: ["Playwright", "Vitest", "Jest", "cargo test", "go test", "pytest", "JUnit", "xUnit", "GUT"],
  herramientas: ["Vite", "npm", "pnpm", "Cargo", "uv", "Gradle", "Docker", "Tailwind CSS"],
  procesadores: ["x64", "arm64"],
  sistema: ["Linux", "Windows", "Mac"], telefono: ["Android", "iPhone"], navegador: ["Chrome", "Firefox", "Safari", "Edge"], lugar: ["Raspberry Pi"],
};

/** Lo primero que se ofrece según qué es. Lo demás del catálogo se encuentra escribiendo. */
const SUGIERE = {
  pagina: { pantalla: ["HTML y CSS", "React", "Svelte", "Astro"], lenguaje: ["JavaScript", "TypeScript"], servidor: ["FastAPI", "Express", "Axum"], datos: ["PostgreSQL", "SQLite"], pruebas: ["Playwright", "Vitest"], herramientas: ["Vite", "npm"], lugares: "navegador" },
  escritorio: { pantalla: ["Tauri 2", "Electron", "WinUI 3", "SwiftUI"], lenguaje: ["Rust", "TypeScript", "C#", "Swift"], datos: ["SQLite", "Archivos JSON"], pruebas: ["cargo test", "Vitest", "xUnit"], herramientas: ["Vite", "npm", "Cargo"], lugares: "sistema" },
  telefono: { pantalla: ["Jetpack Compose", "SwiftUI", "Flutter"], lenguaje: ["Kotlin", "Swift", "Dart"], datos: ["SQLite", "Archivos JSON"], pruebas: ["JUnit"], herramientas: ["Gradle"], lugares: "telefono" },
  comando: { lenguaje: ["Rust", "Go", "Python"], pruebas: ["cargo test", "go test", "pytest"], herramientas: ["Cargo", "uv"], lugares: "sistema" },
  servidor: { lenguaje: ["Python", "TypeScript", "Go"], servidor: ["FastAPI", "Express", "Axum"], pruebas: ["pytest", "Vitest"], herramientas: ["Docker", "uv"], lugares: "sistema" },
  juego: { pantalla: ["Godot 4", "Unity"], lenguaje: ["GDScript", "C#"], pruebas: ["GUT"], lugares: "sistema" },
};

/** Cómo se nombra una conexión cuando nadie le ha puesto nombre. */
const ENLACES = { lenguaje: "se escribe en", datos: "guarda en", servidor: "pide datos a" };
const FRASES = ["pide datos a", "guarda en", "avisa a", "se escribe en"];

const TRABAJO = { git: ["Git", "git-branch"], bitacora: ["Bitácora", "notebook-text"], specs: ["Spec Kit", "clipboard-check"], tdd: ["TDD", "list-checks"], licencia: ["Licencia", ["Ninguna por ahora", "MIT", "Apache 2.0", "GPL 3"]], versiones: ["Versiones", ["Tres números, desde 0.1.0", "Por fecha", "Sin versiones"]], idioma: ["Idioma", ["Español", "Inglés"]], piezas: ["Piezas", ["limites", "entrega-por-partes", "revision-visual"]] };
const DE_INICIO = { git: true, bitacora: true, specs: false, tdd: false, licencia: "Ninguna por ahora", versiones: "Tres números, desde 0.1.0", idioma: "Español", piezas: ["limites", "entrega-por-partes"] };

/** Combinaciones ya hechas, para no empezar de cero. `sin` es lo que queda dicho que no lleva. */
const TRES = ["Linux", "Windows", "Mac"], NAVEGADORES = ["Chrome", "Firefox", "Safari", "Edge"];
const COMBINACIONES = {
  sencilla: { tipo: "pagina", nombre: "Página sencilla", trata: "HTML, CSS y JavaScript", pone: { pantalla: "HTML y CSS", lenguaje: ["JavaScript"], pruebas: ["Playwright"] }, en: NAVEGADORES, sin: ["servidor", "datos"] },
  cuentas: { tipo: "pagina", nombre: "Página con servidor", trata: "React, Express y PostgreSQL", pone: { pantalla: "React", servidor: "Express", lenguaje: ["TypeScript"], datos: "PostgreSQL", pruebas: ["Vitest"], herramientas: ["Vite", "npm"] }, en: NAVEGADORES, sin: [] },
  tauri: { tipo: "escritorio", nombre: "Escritorio ligero", trata: "Tauri 2, Rust, TypeScript y SQLite", pone: { pantalla: "Tauri 2", lenguaje: ["Rust", "TypeScript"], datos: "SQLite", pruebas: ["cargo test", "Vitest"], herramientas: ["Vite", "npm", "Cargo"], procesadores: ["x64", "arm64"] }, en: TRES, sin: ["servidor"] },
  electron: { tipo: "escritorio", nombre: "Escritorio en TypeScript", trata: "Electron y SQLite", pone: { pantalla: "Electron", lenguaje: ["TypeScript"], datos: "SQLite", pruebas: ["Vitest"], herramientas: ["Vite", "npm"], procesadores: ["x64", "arm64"] }, en: TRES, desde: { Windows: "10", Mac: "13" }, sin: ["servidor"] },
  android: { tipo: "telefono", nombre: "Teléfono Android", trata: "Jetpack Compose, Kotlin y SQLite", pone: { pantalla: "Jetpack Compose", lenguaje: ["Kotlin"], datos: "SQLite", pruebas: ["JUnit"], herramientas: ["Gradle"] }, en: ["Android"], sin: ["servidor"] },
  comando: { tipo: "comando", nombre: "Comando de terminal", trata: "Rust, en un solo programa", pone: { lenguaje: ["Rust"], pruebas: ["cargo test"], herramientas: ["Cargo"], procesadores: ["x64", "arm64"] }, en: TRES, sin: ["datos"] },
  api: { tipo: "servidor", nombre: "Servidor con datos", trata: "Python, FastAPI y PostgreSQL", pone: { servidor: "FastAPI", lenguaje: ["Python"], datos: "PostgreSQL", pruebas: ["pytest"], herramientas: ["Docker"], procesadores: ["x64"] }, en: ["Linux"], sin: ["pantalla"] },
  godot: { tipo: "juego", nombre: "Juego en Godot", trata: "Godot 4 y GDScript", pone: { pantalla: "Godot 4", lenguaje: ["GDScript"], pruebas: ["GUT"] }, en: TRES, sin: ["datos"] },
};

/** Lo que se sabe de una tecnología. `solo`, `pide` y `minimos` son las reglas; `dato` es de dónde salen. */
const TECNOLOGIAS = {
  "Tauri 2": {
    razon: "La misma pantalla sirve en los tres sistemas.", va_con: ["Rust", "TypeScript"], pide: "Rust", minimos: { Mac: "10.15" },
    dato: ["Pide Rust, y Mac 10.15 o más. En Linux usa webkit2gtk 4.1, que ya trae Ubuntu 22.04.", "v2.tauri.app/start/prerequisites y github.com/tauri-apps/tauri"],
    duda: ["Windows", "La versión mínima de Windows con Tauri 2: una página oficial dice 7 y otra dice 10."],
  },
  Electron: { razon: "La misma pantalla sirve en los tres sistemas, y todo va en un lenguaje.", va_con: ["TypeScript"], minimos: { Mac: "13", Windows: "10" }, dato: ["Pide Mac 13 o más y Windows 10 o más. En Linux, una versión que su distribución todavía mantenga.", "github.com/electron/electron"] },
  "WinUI 3": { razon: "Se ve y se siente como Windows.", va_con: ["C#"], solo: { sistema: ["Windows"] }, minimos: { Windows: "10" }, dato: ["Es para aplicaciones de Windows, desde Windows 10, versión 1809.", "learn.microsoft.com/windows/apps/winui/winui3"] },
  "Jetpack Compose": { razon: "Es la forma de hoy de hacer pantallas en Android.", va_con: ["Kotlin"], pide: "Kotlin", dato: ["Solo funciona con clases escritas en Kotlin.", "developer.android.com/develop/ui/compose/setup"] },
  "Godot 4": { razon: "Un mismo juego se exporta a varios sistemas.", va_con: ["GDScript"], dato: ["Se exporta a Windows, Linux, Mac, Android, iPhone y la web.", "docs.godotengine.org/en/stable/tutorials/export"] },
  SQLite: { razon: "Los datos van en un solo archivo, sin instalar un servidor.", dato: ["El mismo archivo de datos se puede pasar de un sistema a otro.", "sqlite.org/different.html"] },
  SwiftUI: { va_con: ["Swift"] }, Flutter: { va_con: ["Dart"] },
  PostgreSQL: { razon: "Varias personas pueden escribir al mismo tiempo." }, "HTML y CSS": { razon: "Abre en cualquier navegador y no hay nada que compilar." },
  JavaScript: { razon: "Corre en el navegador sin instalar nada." }, Rust: { razon: "Hace un solo programa, sin nada que instalar aparte." }, Python: { razon: "Es corto de escribir y fácil de leer." },
  Playwright: { razon: "Prueba la página como la usa una persona." },
};

/** Carpetas que ya existen, inventadas. */
const EXISTEN = { "~/proyectos/faro-de-niebla": 14, "~/proyectos/central-reservas-mirador": 212, "~/proyectos/taller-ronda": 86, "~/proyectos/pruebas-sueltas": 0 };
