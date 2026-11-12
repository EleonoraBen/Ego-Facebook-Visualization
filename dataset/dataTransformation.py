# file di trasformazione dei dati da txt in json

import json
import os

# dichiarazione variabili dei file di input e output
EGO_NODE_ID = '0'
directory = os.path.dirname(os.path.abspath(__file__))
ego_circles = os.path.join(directory, 'ego_circles')
ego_edges = os.path.join(directory, 'ego_edges')
output_file = os.path.join(directory, 'egoNetwork.json')

def transformationData():
    nodes = {} # dizionario dei nodi
    links = [] # array dei collegamenti

    # lettura delle cerchie sociali (assegnamo la cerchia di appartenenza a ciascun nodo)
    print("Lettura delle cerchie sociali")
    if os.path.exists(ego_circles):
        with open(ego_circles, 'r') as file:
            for line in file:
                parts = line.strip().split('\t')
                circle_name = parts[0]
                friends = parts[1:]

                for friend_id in friends:
                    if friend_id not in nodes: # se il nodo non è presente nel dizionario lo inseriamo
                        nodes[friend_id] = {
                            "id": friend_id,
                            "label": f"Utente {friend_id}",
                            "circle": circle_name,
                            "weight": 1
                        }
    else:
        print(f"ATTENZIONE: file {ego_circles} non trovato")       

    # lettura dei collegamenti 
    print("Lettura dei collegamenti")
    if os.path.exists(ego_edges):
        with open(ego_edges, 'r') as file:
            for line in file:
                source, target = line.strip().split()

                links.append({
                    "source": source,
                    "target": target,
                    "label": f"Legame {source}-{target}",
                    "value": 1
                })

                # gestione nodi non appartenenti alle cerchie, ma collegati ad altri nodi
                for node_id in (source, target):
                    if node_id not in nodes:
                        nodes[node_id] = {
                            "id": node_id,
                            "label": f"Utente {node_id}",
                            "circle": "Nessuna cerchia",
                            "weight": 1
                        }
    else:
        print(f"ATTENZIONE: file {ego_edges} non trovato")
        return

    # gestione del nodo EGO
    print(f"Gestione del nodo EGO (id: {EGO_NODE_ID})")
    nodes[EGO_NODE_ID] = {
        "id": EGO_NODE_ID,
        "label": "Utente Ego",
        "circle": "EGO",
        "weight": 5 # peso visivo maggiore
    }

    for node_id in list(nodes.keys()):
        if node_id != EGO_NODE_ID:
            links.append({
                "source": EGO_NODE_ID,
                "target": node_id,
                "label": "Legame con Ego",
                "value": 2
            })


    # preparazione file di output
    nodes_list = list(nodes.values())
    final_data = {
        "nodes" : nodes_list,
        "edges" : links
    }

    print(f"Salvataggio file {output_file}")
    with open(output_file, 'w') as file:
        json.dump(final_data, file, indent=4)

if __name__ == "__main__":
    transformationData()

