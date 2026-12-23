export interface Habitacion {
  numero: string;
  libre: boolean;
}

export abstract class Tablero<T> implements Panel {
  private habitaciones: Habitacion[] = [];
  #orden = 1;

  buscar(texto: string): Habitacion[] {
    return this.habitaciones;
  }
}

interface Panel {
  buscar(texto: string): Habitacion[];
}
