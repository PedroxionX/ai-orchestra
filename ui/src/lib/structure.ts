import type { Symbol } from "@/types/Symbol";
import type { SymbolKind } from "@/types/SymbolKind";
import type { Visibility } from "@/types/Visibility";

/** Letter, color and name of each kind. The letters are the ones used by JetBrains, which many people know. */
export const KINDS: Record<SymbolKind, [string, string, string]> = {
  class: ["C", "azul", "Clase"], interface: ["I", "verde", "Interfaz"], enum: ["E", "ciruela", "Enumeración"], record: ["R", "azul", "Registro"], struct: ["S", "ciruela", "Estructura"],
  implementation: ["I", "azul", "Implementación"], module: ["M", "gris", "Módulo"], type: ["T", "azul", "Tipo"], variant: ["E", "verde", "Opción"],
  function: ["f", "rojo", "Función"], method: ["m", "rojo", "Método"], constructor: ["m", "rojo", "Constructor"],
  constant: ["C", "naranja", "Constante"], variable: ["V", "naranja", "Variable"], field: ["F", "ciruela", "Campo"], signal: ["s", "ocre", "Señal"],
};
export const WHO: Record<Visibility, string> = {
  publico: "se puede usar desde cualquier parte", protegido: "solo la usan su clase y las que heredan", paquete: "solo se usa dentro de su paquete", privado: "solo se usa aquí adentro",
};

export interface Row {
  symbol: Symbol;
  depth: number;
  /** Stays the same when lines are added above it. */
  key: string;
}

/** The rows in sight, from top to bottom. */
export function visible(list: Symbol[], closed: ReadonlySet<string>, depth = 0, above = ""): Row[] {
  const seen = new Map<string, number>();
  return list.flatMap((symbol) => {
    const name = `${above}/${symbol.kind} ${symbol.label}`;
    // The same method may be written twice.
    const times = seen.get(name) ?? 0;
    seen.set(name, times + 1);
    const key = times ? `${name}#${times}` : name;
    return [{ symbol, depth, key }, ...(closed.has(key) ? [] : visible(symbol.children, closed, depth + 1, key))];
  });
}

export const describe = ({ kind, visibility, label, line }: Symbol) => `${label}\n${KINDS[kind][2]}${visibility ? `, ${WHO[visibility]}` : ""}. Línea ${line}`;
