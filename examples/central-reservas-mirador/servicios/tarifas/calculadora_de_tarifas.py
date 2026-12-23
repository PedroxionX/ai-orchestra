from modelos import Tarifa


class CalculadoraDeTarifas(Tarifa):
    impuesto: float = 0.16

    def __init__(self, temporada: str):
        self.temporada = temporada
        self._cache: dict = {}

    def calcular(self, noches: int) -> float:
        return 0.0

    @staticmethod
    def redondear(valor: float) -> float:
        return round(valor, 2)

    def _ajustar(self):
        pass
