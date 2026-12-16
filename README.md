# Progetto Information Visualization: Visualizzazione della rete Ego-Facebook

Progetto per il corso *Models and Algorithms for Data Visualization*.

## 1. Dataset
Il progetto usa il dataset **ego-Facebook** della *Stanford Large Network Dataset Collection* SNAP (https://snap.stanford.edu/data/ego-Facebook.html).

Il dataset contiene le "circles" (liste di amici) di utenti Facebook. I dati sono stati raccolti da partecipanti a un sondaggio tramite un'app Facebook e comprendono le **ego network** (la rete di amici di un utente). Al fine del nostro progetto, è stata selezionata una sola persona di interessa anonimizzata (**ego**), di cui sono stati selezionati **edges** e **circles**.

Nella cartella **dataset** sono presenti i seguenti file:
- ego_edges: collegamenti nella rete (ego network) del nodo di interesse. Il nodo analizzato non viene riportato, ma si assume che sia collegato ad ogni nodo che appare in questa lista.
- ego_circles: lista delle cerchie sociali del nodo di interesse. Ogni riga contiene una cerchia distinta: il primo elemento è il nome della cerchia, seguito dagli id dei nodi che ne fanno parte.
- dataTransformation.py : script Python per la conversione dei dati grezzi in formato strutturato JSON
- cardinalityStats.py : script Python per il calcolo della cardinalità della rete
- egoNetwork.json : dataset strutturato per la visualizzazione

## 2. Struttura Repository
La repository contiene, oltre alla cartella dataset sopra descritta, i seguenti file:
- index.html : restituzione via web dell'applicazione grafica
- script.js : utilizzo della libreria D3.js per la visualizzazione e l'interazione con la ego network
- style.css : definizione dello stile della pagina 

## 3. Avvio applicazione
Per avviare l'applicazione è possibile procedere in due modalità:
1. Avvio mediante linea di comando: posizionarsi nella cartella principale del progetto ed eseguire  
```bash
python -m http.server 8000
```
quindi aprire il browser all'indirizzo `http://localhost:8000`.

2. Avvio mediante Visual Studio Code: aprire la cartella del progetto e avviare l'estensione **Live Server** sul file `index.html`.

