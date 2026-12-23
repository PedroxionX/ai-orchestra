namespace Faro.Combate;

public class Enemigo : Entidad, IDisipable
{
    private int vida = 3;
    public float Velocidad { get; set; }
    int niebla;

    public void Disipar(float fuerza) { }
    protected bool Ve(Jugador jugador) => true;
}
