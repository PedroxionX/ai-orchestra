//! What each language declares, as a tree.
mod common;
use app_core::model::Error;
use common::*;

const RUST: &str = r#"pub(crate) const FILES: [&str; 3] = ["a", "b", "c"];
static TOTAL: u8 = 0;
pub struct Permissions {
    pub personal: Option<PathBuf>,
    folders: bool,
}
pub enum When {
    AtStart,
    OnTouch(Vec<String>),
}
pub trait Reader: Clone {
    fn read(&self, path: &str) -> String;
}
impl Reader for Permissions {
    fn read(&self, path: &str) -> String {
        const LOCAL: u8 = 1;
        fn helper() {}
        path.into()
    }
}
impl<'a> Permissions {
    pub fn new(a: &'a Path, _: u8) -> Self {
        todo!()
    }
}
fn at(folder: &str, name: &str) -> String {
    folder.into()
}
mod tests {
    #[test]
    fn works() {}
}
"#;
const CPP: &str = r#"#ifndef FARO_H
#define FARO_H
#define VERSION 2
constexpr int MAXIMO = 60;
static int total = 0;
namespace faro {
enum class Luz { Roja, Verde };
class Estacion : public Equipo {
    int secreto;
public:
    explicit Estacion(double umbral);
    ~Estacion();
    void agregar(const Sensor& sensor, int veces = 1) { int local = veces; }
protected:
    const Sensor* ultimo() const;
private:
    std::vector<Sensor> sensores_;
    double *umbral_ = nullptr;
};
template <typename T> struct Caja { T valor; T lista[3]; };
}
void Estacion::agregar(const Sensor& s) {}
static double a_nudos(double metros, int);
#endif
"#;
const C: &str = r#"#define MAXIMO 3
struct punto { int x; char *nombre; };
typedef struct { int y; } caja;
typedef unsigned int entero;
enum luz { ROJA, VERDE };
static int suma(int a, char *lista[]) { int local = 1; return a; }
char *nombre(void);
"#;
const GO: &str = r#"package faro

const Maximo = 3
const (
	Rojo Luz = iota
	verde
)

var total int

type Estacion struct {
	Equipo
	Nombre    string
	umbral, x float64
}
type Lector interface {
	Leer(b []byte) (int, error)
}
type Luz int

func Nueva(a, b int, nombre string) *Estacion {
	const local = 1
	return nil
}
func (e *Estacion) Agregar(s Sensor) error { return nil }
func (o Otro) apagar()                     {}
"#;
const JAVASCRIPT: &str = r#"const MAXIMO = 3;
let total = 0;
export class Faro extends Equipo {
  #luz = 1;
  nombre;
  constructor(nombre) { const local = 1; }
  encender(viento, veces = 2) {}
}
function suma(a, ...otros) { function adentro() {} }
export const doble = (x) => x * 2;
export default function ver() {}
const { a } = b;
"#;
const TYPESCRIPT: &str = r#"export type Id = string;
export const TOPE: number = 3;
export interface Lector extends Base { nombre: string; leer(id: Id): Promise<string>; }
enum Luz { Roja, Verde = 2 }
export abstract class Faro implements Lector {
  private luz?: Luz;
  constructor(readonly nombre: string) {}
  async leer(id: Id, veces?: number): Promise<string> { return ""; }
  protected abstract apagar(): void;
}
const sumar = (a: number, b = 1): number => a + b;
export function Pantalla({ faro }: { faro: Faro }) { const [a, b] = usar(); }
"#;
const PYTHON: &str = r#"MAXIMO = 3
registro = crear()

class Faro(Equipo):
    altura: float = 1.5

    def __init__(self, nombre: str, luz=None):
        self.nombre = nombre
        self._luz: Luz = luz
        local = 1

    @staticmethod
    def crear(*nombres) -> "Faro":
        def adentro(): ...

def suma(a: int, b: int = 2) -> int:
    return a + b
"#;
const JAVA: &str = r#"public class Faro extends Equipo {
    public static final int TOPE = 3;
    private final Luz luz;
    public Faro(Luz luz) { int local = 1; }
    protected List<Sensor> leer(final String id, int... veces) { return null; }
    enum Color { ROJO, VERDE }
}
interface Lector { void leer(); }
"#;
const CSHARP: &str = r#"namespace Costa;
public class Faro : Equipo
{
    private int luz;
    public string Nombre { get; set; }
    public Faro(string nombre) { }
    internal bool Encender(double viento, int veces = 1) => true;
}
public enum Color { Rojo, Verde }
"#;
const KOTLIN: &str = r#"const val MAXIMO = 3
class Faro(val nombre: String, private var umbral: Double, x: Int) : Equipo(), Lector {
    private val sensores: List<Sensor> = listOf()
    fun encender(viento: Double, veces: Int = 2): Boolean {
        val local = 1
        return true
    }
    internal fun apagar() {}
    companion object {
        fun crear(): Faro = TODO()
    }
}
interface Lector { fun leer(): Int? }
enum class Luz { ROJA, VERDE }
object Registro {
    val total = 1
}
data class Punto(val x: Int)
fun suma(a: Int): Int = a
"#;
const PHP: &str = r#"<?php
namespace Costa;
const MAXIMO = 3;
interface Lector { public function leer(): int; }
enum Luz: string { case Roja = 'r'; }
class Faro extends Equipo implements Lector {
    const TOPE = 5;
    private ?int $umbral = 1;
    public function __construct(private string $nombre, int $x = 1) {}
    protected function leer(Sensor $s, &$otro): int { return 1; }
}
function suma(int $a, $b) {}
"#;
const RUBY: &str = r#"MAXIMO = 3
module Costa
  class Faro < Equipo
    attr_reader :nombre, :umbral
    def initialize(nombre, umbral = 1)
      @nombre = nombre
    end
    def self.crear(a:); end
    private
    def avisar; end
  end
end
def suma(a, *b); end
"#;
const SWIFT: &str = r#"let maximo = 3
public class Faro: Equipo, Lector {
    private var sensores: [Sensor] = []
    public init(nombre: String) {}
    func encender(_ viento: Double, con luz: Luz = .roja) -> Bool { let local = 1; return true }
}
struct Punto { let x: Int }
protocol Lector {
    var total: Int { get }
    func leer() -> Int
}
enum Luz { case roja, verde(Int) }
extension Faro { func apagar() {} }
func suma(a: Int) -> Int { a }
"#;
const DART: &str = r#"const maximo = 3;
int total = 0;
abstract class Faro extends Equipo with Aviso implements Lector {
  final String nombre;
  double _umbral = 1;
  Faro(this.nombre, {int x = 1});
  Faro.vacio() : nombre = '';
  bool encender(double viento, [int? veces]) { var local = 1; return true; }
  int get cuenta => 1;
  void avisar();
}
enum Luz { roja, verde }
extension Extra on Faro { void apagar() {} }
int suma(int a, {required int b}) => a;
"#;

const GDSCRIPT: &str = r#"@tool
class_name Faro
extends Node2D

signal encendido(viento: float, veces)
signal apagado
enum Luz { ROJA, VERDE = 2 }
enum { SUELTA }
const TOPE: int = 3
const Base = preload("res://base.gd")
@export var altura: float = 1.5
@export_range(0, 10) var umbral := 2
@onready var _lampara: Sprite2D = $Lampara
static var total = 0
var viento: float:
	set(valor):
		viento = valor

func _init(nombre: String, luz := Luz.ROJA) -> void:
	var local = 1

func encender(viento: float, veces: int = 2, otro = null) -> bool:
	const L = 1
	var f = func(x): return x
	return true

static func crear(): pass

class Lampara extends Resource:
	var color: Color
	func brillar() -> void: pass
"#;

/// Line, who can use it, what it is, name, types of the parameters and type.
#[track_caller]
fn check(file: &str, code: &str, expected: &str) {
    let d = temp_project(&[(file, code)]);
    let tree = open(&d).structure(file).unwrap().text();
    assert_eq!(tree.trim_end(), expected.trim_start_matches('\n').trim_end(), "\n{tree}");
}

#[test]
fn rust() {
    check(
        "m.rs",
        RUST,
        r#"
    1 ~ constante FILES: [&str; 3]
    2 - variable TOTAL: u8
    3 + estructura Permissions
    4   + campo personal: Option<PathBuf>
    5   - campo folders: bool
    7 + enumeración When
    8     opción AtStart
    9     opción OnTouch(Vec<String>)
   11 + interfaz Reader
   12   + método read(&self, &str) -> String
   14   implementación impl Reader for Permissions
   15     método read(&self, &str) -> String
   21   implementación impl<'a> Permissions
   22   + método new(&'a Path, u8) -> Self
   26 - función at(&str, &str) -> String
   29 - módulo tests
   31   - función works()
"#,
    );
}

#[test]
fn cpp() {
    check(
        "m.hpp",
        CPP,
        r#"
    3 + constante VERSION
    4 + constante MAXIMO: int
    5 - variable total: int
    6 + módulo faro
    7   + enumeración Luz
    7       opción Roja
    7       opción Verde
    8   + clase Estacion
    9     - campo secreto: int
   11     + constructor Estacion(double)
   12     + método ~Estacion()
   13     + método agregar(const Sensor&, int): void
   15     # método ultimo(): const Sensor*
   17     - campo sensores_: std::vector<Sensor>
   18     - campo umbral_: double*
   20   + estructura Caja
   20     + campo valor: T
   20     + campo lista: T[3]
   22   método Estacion::agregar(const Sensor&): void
   23 - función a_nudos(double, int): double
"#,
    );
}

#[test]
fn c() {
    check(
        "m.c",
        C,
        r#"
    1 + constante MAXIMO
    2 + estructura punto
    2   + campo x: int
    2   + campo nombre: char*
    3 + estructura caja
    3   + campo y: int
    4 + tipo entero
    5 + enumeración luz
    5     opción ROJA
    5     opción VERDE
    6 - función suma(int, char*[]): int
    7 + función nombre(void): char*
"#,
    );
}

#[test]
fn go() {
    check(
        "m.go",
        GO,
        r#"
    3 + constante Maximo
    5 + constante Rojo: Luz
    6 ~ constante verde
    9 ~ variable total: int
   11 + estructura Estacion
   13   + campo Nombre: string
   14   ~ campo umbral: float64
   14   ~ campo x: float64
   25   + método Agregar(Sensor) error
   16 + interfaz Lector
   17   + método Leer([]byte) (int, error)
   19 + tipo Luz
   21 + función Nueva(int, int, string) *Estacion
   26 ~ método (Otro) apagar()
"#,
    );
}

#[test]
fn javascript() {
    check(
        "m.js",
        JAVASCRIPT,
        r#"
    1   constante MAXIMO
    2   variable total
    3 + clase Faro
    4   - campo #luz
    5   + campo nombre
    6   + método constructor(nombre)
    7   + método encender(viento, veces)
    9   función suma(a, ...otros)
   10 + función doble(x)
   11 + función ver()
"#,
    );
}

#[test]
fn typescript() {
    check(
        "m.ts",
        TYPESCRIPT,
        r#"
    1 + tipo Id
    2 + constante TOPE: number
    3 + interfaz Lector
    3   + campo nombre: string
    3   + método leer(Id): Promise<string>
    4   enumeración Luz
    4     opción Roja
    4     opción Verde
    5 + clase Faro
    6   - campo luz: Luz
    7   + método constructor(string)
    8   + método leer(Id, number): Promise<string>
    9   # método apagar(): void
   11   función sumar(number, b): number
   12 + función Pantalla({ faro: Faro })
"#,
    );
}

#[test]
fn python() {
    check(
        "m.py",
        PYTHON,
        r#"
    1 + constante MAXIMO
    2 + variable registro
    4 + clase Faro
    5   + campo altura: float
    7   + método __init__(str, luz)
    8   + campo nombre
    9   - campo _luz: Luz
   13   + método crear(*nombres): "Faro"
   16 + función suma(int, int): int
"#,
    );
}

#[test]
fn java() {
    check(
        "M.java",
        JAVA,
        r#"
    1 + clase Faro
    2   + campo TOPE: int
    3   - campo luz: Luz
    4   + constructor Faro(Luz)
    5   # método leer(String, int...): List<Sensor>
    6   ~ enumeración Color
    6       opción ROJO
    6       opción VERDE
    8 ~ interfaz Lector
    8   + método leer(): void
"#,
    );
}

#[test]
fn csharp() {
    check(
        "M.cs",
        CSHARP,
        r#"
    2 + clase Faro
    4   - campo luz: int
    5   + campo Nombre: string
    6   + constructor Faro(string)
    7   ~ método Encender(double, int): bool
    9 + enumeración Color
    9     opción Rojo
    9     opción Verde
"#,
    );
}

#[test]
fn kotlin() {
    check(
        "m.kt",
        KOTLIN,
        r#"
    1 + constante MAXIMO
    2 + clase Faro
    2   + campo nombre: String
    2   - campo umbral: Double
    3   - campo sensores: List<Sensor>
    4   + método encender(Double, Int): Boolean
    8   ~ método apagar()
    9   + clase companion
   10     + método crear(): Faro
   13 + interfaz Lector
   13   + método leer(): Int?
   14 + enumeración Luz
   14     opción ROJA
   14     opción VERDE
   15 + clase Registro
   16   + campo total
   18 + registro Punto
   18   + campo x: Int
   19 + función suma(Int): Int
"#,
    );
}

#[test]
fn php() {
    check(
        "m.php",
        PHP,
        r#"
    3 + constante MAXIMO
    4 + interfaz Lector
    4   + método leer(): int
    5 + enumeración Luz
    5     opción Roja
    6 + clase Faro
    7   + constante TOPE
    8   - campo $umbral: ?int
    9   + método __construct(string, int)
    9   - campo $nombre: string
   10   # método leer(Sensor, &$otro): int
   12 + función suma(int, $b)
"#,
    );
}

#[test]
fn ruby() {
    check(
        "m.rb",
        RUBY,
        r#"
    1 + constante MAXIMO
    2 + módulo Costa
    3   + clase Faro
    4     + campo nombre
    4     + campo umbral
    5     + método initialize(nombre, umbral)
    8     + método crear(a)
   10     - método avisar()
   13 + función suma(a, *b)
"#,
    );
}

#[test]
fn swift() {
    check(
        "m.swift",
        SWIFT,
        r#"
    1 ~ variable maximo
    2 + clase Faro
    3   - campo sensores: [Sensor]
    4   + método init(String)
    5   ~ método encender(Double, Luz) -> Bool
    7 ~ estructura Punto
    7   ~ campo x: Int
    8 ~ interfaz Lector
    9   + campo total: Int
   10   + método leer() -> Int
   12 ~ enumeración Luz
   12     opción roja
   12     opción verde(Int)
   13   implementación extension Faro
   13   ~ método apagar()
   14 ~ función suma(Int) -> Int
"#,
    );
}

#[test]
fn dart() {
    check(
        "m.dart",
        DART,
        r#"
    1 + constante maximo
    2 + variable total: int
    3 + clase Faro
    4   + campo nombre: String
    5   - campo _umbral: double
    6   + constructor Faro(this.nombre, int)
    7   + método vacio()
    8   + método encender(double, int?): bool
    9   + campo cuenta: int
   10   + método avisar(): void
   12 + enumeración Luz
   12     opción roja
   12     opción verde
   13   implementación extension Extra on Faro
   13   + método apagar(): void
   14 + función suma(int, int): int
"#,
    );
}

#[test]
fn gdscript() {
    check(
        "m.gd",
        GDSCRIPT,
        r#"
    2 + clase Faro
    5   + señal encendido(float, veces)
    6   + señal apagado
    7   + enumeración Luz
    7       opción ROJA
    7       opción VERDE
    8     opción SUELTA
    9   + constante TOPE: int
   10   + constante Base
   11   + campo altura: float
   12   + campo umbral
   13   - campo _lampara: Sprite2D
   14   + campo total
   15   + campo viento: float
   19   - método _init(String, luz)
   22   + método encender(float, int, otro) -> bool
   27   + método crear()
   29   + clase Lampara
   30     + campo color: Color
   31     + método brillar() -> void
"#,
    );
    check(
        "suelto.gd",
        "extends Node\nvar vida: int\nfunc _ready() -> void:\n\tpass\n",
        "    2 + variable vida: int\n    3 - función _ready() -> void",
    );
}

#[test]
fn says_when_it_cannot_read_a_file() {
    let d = temp_project(&[("a.css", "a {}"), ("README.md", "# A"), ("vacio.rs", "")]);
    let p = open(&d);
    for f in ["a.css", "README.md"] {
        assert!(matches!(p.structure(f), Err(Error::NoStructure(_))), "{f}");
    }
    assert!(p.structure("../a.rs").is_err());
    assert!(p.structure("vacio.rs").unwrap().symbols.is_empty());
}

#[test]
fn classes_of_the_new_languages_have_what_is_written_apart() {
    let d = temp_project(&[
        (
            "a.rs",
            "pub struct Faro { luz: Luz }\nimpl Encendible for Faro { fn encender(&self, veces: u8) -> bool { true } }\nimpl<'a> Faro { pub fn nuevo() -> Self { todo!() } }\n",
        ),
        ("luz.rs", "pub enum Luz { Roja }\n"),
        ("encendible.rs", "pub trait Encendible { fn encender(&self, veces: u8) -> bool; }\n"),
        ("faro.go", "package a\ntype Torre struct { Base; Alto int }\nfunc (t *Torre) Subir(n int) error { return nil }\n"),
        ("faro.hpp", "class Costa { public: Barco* cerca(int radio); private: Barco barco_; };\n"),
        ("barco.h", "struct Barco { int eslora; };\n"),
    ]);
    let p = open(&d);
    let card = |f: &str| {
        let c = &p.classes[f][0];
        (c.name.as_str(), c.inherits.join(", "), c.fields.iter().chain(&c.methods).map(ToString::to_string).collect::<Vec<_>>())
    };
    assert_eq!(
        card("a.rs"),
        ("Faro", "Encendible".into(), vec!["- luz: Luz".into(), "+ encender(&self, veces: u8): bool".into(), "+ nuevo(): Self".into()])
    );
    assert_eq!(card("faro.go"), ("Torre", "Base".into(), vec!["+ Alto: int".into(), "+ Subir(n int): error".into()]));
    assert_eq!(card("faro.hpp"), ("Costa", String::new(), vec!["- barco_: Barco".into(), "+ cerca(int radio): Barco*".into()]));
    let connects = |from: &str, to: &str, kind| p.connections.iter().any(|c| c.from == from && c.to == to && c.kind == kind);
    use app_core::model::ConnectionKind::*;
    assert!(connects("a.rs", "encendible.rs", Inherits) && connects("a.rs", "luz.rs", Uses));
    // C, C++ and their headers know each other.
    assert!(connects("faro.hpp", "barco.h", Uses));
}
