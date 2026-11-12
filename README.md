# Progetto Information Visualization: Visualizzazione della rete Ego-Facebook

Progetto per il corso *Models and Algorithms for Data Visualization*.

## 1. Dataset
Il progetto usa il dataset **ego-Facebook** della *Stanford Large Network Dataset Collection* SNAP (https://snap.stanford.edu/data/ego-Facebook.html).

Il dataset contiene le "circles" (liste di amici) di utenti Facebook. I dati sono stati raccolti da partecipanti a un sondaggio tramite un'app Facebook e comprendono le **ego network** (la rete di amici di un utente). Al fine del nostro progetto, è stata selezionata una sola persona di interessa anonimizzata (**ego**), di cui sono stati selezionati **edges** e **circles**.

Nella cartella **dataset** sono presenti i seguenti file:
- ego_edges: collegamenti nella rete (ego network) del nodo di interesse. Il nodo analizzato non viene riportato, ma si assume che sia collegato ad ogni nodo che appare in questa lista.
- ego_circles: lista delle cerchie sociali del nodo di interesse. Ogni riga contiene una cerchia distinta: il primo elemento è il nome della cerchia, seguito dagli id dei nodi che ne fanno parte.

