import json
import os

directory = os.path.dirname(os.path.abspath(__file__))
file_directory = os.path.join(directory, 'egoNetwork.json') 

with open(file_directory, 'r', encoding='utf-8') as file:
    data = json.load(file)

# Calcolo della cardinalità della rete
nodes = len(data.get('nodes', []))
links = len(data.get('edges', []))

print("--- STATISTICHE DEL DATASET ---")
print(f"Cardinalità dei nodi (|V|): {nodes}")
print(f"Cardinalità dei legami (|E|): {links}")