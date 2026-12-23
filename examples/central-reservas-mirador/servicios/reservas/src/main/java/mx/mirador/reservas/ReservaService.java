package mx.mirador.reservas;

public class ReservaService extends ServicioBase implements Cancelable {
    private final Calendario calendario;
    private final PoliticaDeCancelacion politica;

    public Reserva crear(Solicitud solicitud) { return null; }

    public Reembolso cancelar(UUID id, String motivo) { return null; }

    protected void avisar(Reserva reserva) {}
}
