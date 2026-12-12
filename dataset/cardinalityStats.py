import json
import os

directory = os.path.dirname(os.path.abspath(__file__))
file_directory = os.path.join(directory, 'egoNetwork.json') 

with open(file_directory, 'r', encoding='utf-8') as file:
    data = json.load(file)

# Calcolo della cardinalità della rete
nodes = len(data.get('nodes', []))

archi_unici = set()
for e in data.get('edges', []):
    a, b = str(e['source']), str(e['target'])
    if a != b:
        coppia = (a, b) if a < b else (b, a)
        archi_unici.add(coppia)

links = len(archi_unici)

print("--- STATISTICHE DEL DATASET ---")
print(f"Cardinalità dei nodi (|V|): {nodes}")
print(f"Cardinalità dei legami (|E|): {links}")