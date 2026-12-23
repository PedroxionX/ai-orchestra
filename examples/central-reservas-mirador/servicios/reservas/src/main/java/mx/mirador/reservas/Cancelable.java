package mx.mirador.reservas;

interface Cancelable {
    Reembolso cancelar(UUID id, String motivo);
}
