# Notebook

A prompt is made of free text and pieces: parts that are reused and say what they are. Here is how to use them, how to design one and how to propose it. Don't write directly in `piezas/`, `prompts/`, `INDICE.md`, `arquitectura.toml` or `contexto/`: propose, and a person decides. The names of files and options are in Spanish, whatever the language of the text. Write them as they are here.

## Use a piece

`ai-orchestra pieces` shows the ones there are, with their options and an example to copy. In the prompt, each one goes in its own block, against the margin:

````markdown
+++
formato = 1
titulo = "Tidy up the home page"
+++

Tidy up the home page.

```pieza limites
no_tocar = ["the menu"]
```
````

`ai-orchestra build prompt.md` shows the final text.

If the prompt is for one of your agent's commands, put it in the header: `comando = "/speckit-plan"`. It comes out first and without a tag, so the agent recognizes it.

## When a piece is worth it

- **Reusable:** the same instruction works in several prompts.
- **The prompt's own:** it only works there. It goes inside the prompt, in a `pieza-propia` block, with what it is, a title and its text:

````markdown
```pieza-propia contexto What I already measured
The page takes 4 seconds to open.
```
````

- **Free text:** the request itself. Don't turn it into a piece.
- **A file:** goes in its own block, like the ones for pieces, so it isn't mistaken for what the person wrote. ```` ```archivo-externo notes.md ```` has its content inside; ```` ```archivo-proyecto docs/guide.md ```` is empty, and whoever receives the prompt reads the file in the project. Never one with passwords or keys.

## Design a piece

1. A single idea. If it says two things, they are two pieces.
2. `proposito` says what it is: `objetivo` (goal), `contexto` (context), `instrucciones` (instructions), `restricciones` (limits), `rol` (role), `herramientas` (tools), `entrega` (what to hand in) or `terminado-cuando` (done when). If none fits, make up another one in lowercase, with hyphens.
3. Add an option only if it really changes between prompts. What is fixed goes in the text.
4. `{{opcion}}` puts its value. With `frase`, the sentence appears only if the option has a value.
5. The name goes in lowercase without accents, with hyphens, and is the name of the file.
6. Don't force a choice. The person can leave any option blank and, in `una` and `varias`, write something other than the `valores`. With `frase`, the text reads well even if it's missing.

A complete example, `short-summary.md`:

````markdown
+++
formato = 1
nombre = "short-summary"
descripcion = "How I want the summary at the end"
proposito = "entrega"
principal = "lines"

[opciones.lines]
etiqueta = "Most lines"
tipo = "numero"
minimo = 3
maximo = 20
inicial = 8
frase = "in {{lines}} lines or fewer"

[opciones.pending]
etiqueta = "Say first what is missing"
tipo = "si_no"
inicial = true
frase = "Say first what you didn't test or left half done."
+++

When you finish, sum up {{lines}} what changed and how I can review it. {{pending}}
````

Types of option: `texto` (text), `texto_largo` (long text), `numero` (number, with `minimo` and `maximo`), `si_no` (yes or no), `una` and `varias` (one and several, with `valores`), and `lista` (list). `obligatoria = true` (required) is only for an option without which the piece would say nothing. The `principal` one can be written next to the name: `pieza short-summary 5`.

## Validate and propose

1. Write the complete version in `.ai-orchestra/borradores/`; if the project has no `.ai-orchestra/`, in a temporary folder. To change something that already exists, start from a copy with the same name.
2. `ai-orchestra validate .ai-orchestra/borradores/short-summary.md` says what to fix, with its line.
3. `ai-orchestra propose .ai-orchestra/borradores/short-summary.md --author "your name" --reason "why it's needed"` leaves it in the tray.
4. Tell the person and wait. They review it in AI Orchestra, in Propuestas. `ai-orchestra proposals` says which ones are still there.

The index is proposed the same way, with an `INDICE.md` file, and so is the project's context: `--target contexto/name.md`. Link the context from "Read first" in the index; otherwise nobody will find it.

## Deliver a mockup

A person sees your mockups in AI Orchestra, in its Mockups section, just as you made them. Put them in their own folder, inside `.ai-orchestra/mockups/`, with an `index.html` that opens them, and deliver it:

```bash
ai-orchestra mockup .ai-orchestra/mockups/home --title "Home screen" --about "Three ways to arrange what is pending"
```

The folder has everything they use, because there is no internet there. If something is going to be missing, the command says what and how to fix it. `ai-orchestra mockup`, with nothing else, explains the rest, also what to do if it isn't a page. `ai-orchestra mockups` says how far each one is. If you are asked to correct it, work in the same folder and deliver it with the command in that text, with `--corrects`: it is its next version, not another mockup.

For a piece to ask for its result to be delivered this way, put `se_ve_en = "vitrina"` in its header.

## Architecture and scripts

- `ai-orchestra architecture` says what parts the project has, how they talk to each other and whether the diagram may be out of date. If there is none yet, it explains how to write it. It's proposed the same way, with an `arquitectura.toml` file.
- `ai-orchestra scripts` says which scripts there are and which ones you can run: the ones that a person already read and aren't delicate, if they allowed it. `ai-orchestra run name` runs it in the window, in front of them, and gives you what it wrote. If it says no, tell the person and wait; don't run it some other way. In a network of machines, with `.ai-orchestra/red.toml`, `ai-orchestra network` says what there is and what was read; a change to that file is proposed, and with `run name --on machine` the person accepts each time. Don't go in through SSH yourself.

## When you finish: logbook and archive

- `ai-orchestra work` says what there is to do, and `ai-orchestra work 21 --next` gives the text to work on a card. When you finish it, leave it to be reviewed with the command in that text: only the person moves it to what is finished. If you don't finish it, the same text has the command to say, with `--note`, what is done, what is left and the next step: whoever goes on gets it. Don't write in `.ai-orchestra/trabajo/`. If you find something missing, propose a card: `ai-orchestra work --title "…" --reason "why" --author "your name"`.
- If the project has a `BITACORA.md`, look for the row of your request when you finish: the one that links to your prompt and doesn't say what was done. Complete it instead of adding another one. If there is none, follow what the project's guide asks.
- When you finish the task of a prompt from the notebook, archive it: `ai-orchestra archive its-name`; if it is personal, with `--personal`. It leaves the list without being moved or deleted. If it will be used several times, it has `estado = "conservado"` in its header and isn't archived.
