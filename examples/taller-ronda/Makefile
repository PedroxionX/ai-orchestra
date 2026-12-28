CARPETA := servicio
HOY = $(shell date +%F)

.PHONY: ayuda avisos limpia

ayuda: ## Dice qué se puede hacer
	@echo 'make avisos, make limpia'

# Manda los avisos de las bicicletas que ya están listas.
avisos: lista.txt
	python3 $(CARPETA)/avisos/enviar.py

lista.txt:
	date > lista.txt

limpia:
	rm -f lista.txt
