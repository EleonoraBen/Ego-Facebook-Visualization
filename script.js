console.log("script.js caricato!");


const container = document.getElementById("graph-container");
const width = container.clientWidth;
const height = container.clientHeight;

// Creazione dell'elemento SVG principale
const svg = d3.select("#graph-container")
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", [0, 0, width, height]);

// Gruppo contenitore su cui applicare Pan & Zoom
const g = svg.append("g");

// Configurazione Zoom & Pan
const zoom = d3.zoom()
    .scaleExtent([0.2, 5])
    .on("zoom", (event) => {
        g.attr("transform", event.transform);
    });

svg.call(zoom);

// Collegamento bottoni Zoom (+/- e Reset)
d3.select("#zoom-in").on("click", () => {
    svg.transition().duration(300).call(zoom.scaleBy, 1.3);
});
d3.select("#zoom-out").on("click", () => {
    svg.transition().duration(300).call(zoom.scaleBy, 0.75);
});
d3.select("#zoom-reset").on("click", () => {
    svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity);
});

const tooltip = d3.select("#tooltip");

// Caricamento del dataset JSON
d3.json("dataset/egoNetwork.json").then(data => {
    const nodes = data.nodes;
    const links = data.edges; // Nel JSON la chiave è "edges"

    // Calcolo del grado (numero di connessioni) per ciascun nodo
    const degreeMap = {};
    nodes.forEach(n => degreeMap[n.id] = 0);
    links.forEach(l => {
        degreeMap[l.source] = (degreeMap[l.source] || 0) + 1;
        degreeMap[l.target] = (degreeMap[l.target] || 0) + 1;
    });
    nodes.forEach(n => n.degree = degreeMap[n.id]);

    // Aggiornamento badge statistiche nella toolbar
    d3.select("#network-stats").text(`${nodes.length} Nodi | ${links.length} Legami`);

    // Scala cromatica: ColorBrewer Set3 (12 toni pastello) per le cerchie
    const circleScale = d3.scaleOrdinal(d3.schemeSet3);

    function getNodeColor(d) {
        if (d.circle === "EGO") return "#1e293b";          // Contrasto scuro per Ego
        if (d.circle === "Nessuna cerchia") return "#cbd5e1"; // Grigio neutro
        return circleScale(d.circle);
    }

    // Scala dimensionale per il raggio in base all'attributo "weight"
    function getNodeRadius(d) {
        return d.circle === "EGO" ? 16 : 5 + Math.sqrt(d.weight || 1);
    }

    // Simulazione fisica Force-Directed
    const simulation = d3.forceSimulation(nodes)
        .force("link", d3.forceLink(links)
            .id(d => d.id)
            // I legami tra Alters (value 1) tirano di più per formare cluster visibili;
            // i legami con Ego (value 2) hanno distanza maggiore per tenere Ego al centro senza schiacciare i cluster.
            .distance(d => d.value === 2 ? 180 : 45)
            .strength(d => d.value === 2 ? 0.08 : 0.6)
        )
        .force("charge", d3.forceManyBody().strength(-110))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius(d => getNodeRadius(d) + 3));

    // Disegno degli archi (Lines)
    const link = g.append("g")
        .attr("class", "links-layer")
        .selectAll("line")
        .data(links)
        .join("line")
        .attr("class", "link")
        .attr("stroke-width", d => d.value === 2 ? 1.4 : 0.7)
        .attr("stroke-opacity", d => d.value === 2 ? 0.45 : 0.25);

    // Disegno dei nodi (Points / Circles)
    const node = g.append("g")
        .attr("class", "nodes-layer")
        .selectAll("circle")
        .data(nodes)
        .join("circle")
        .attr("class", d => d.circle === "EGO" ? "node node-ego" : "node")
        .attr("r", d => getNodeRadius(d))
        .attr("fill", d => getNodeColor(d))
        .call(drag(simulation));

    // Disegno delle etichette testuali
    const label = g.append("g")
        .attr("class", "labels-layer")
        .selectAll("text")
        .data(nodes)
        .join("text")
        .attr("class", d => d.circle === "EGO" ? "node-label ego-label" : "node-label")
        .attr("dx", d => getNodeRadius(d) + 4)
        .attr("dy", 4)
        .text(d => d.label)
        .style("display", d => d.circle === "EGO" ? "block" : "none");

    // Gestione interazione Tooltip (Details-on-demand)
    node.on("mouseover", (event, d) => {
        tooltip
            .style("opacity", 1)
            .html(`
                <strong>${d.label}</strong> (ID: ${d.id})<br>
                Cerchia: <strong>${d.circle}</strong><br>
                Connessioni (Grado): ${d.degree}
            `);
    })
    .on("mousemove", (event) => {
        tooltip
            .style("left", (event.pageX + 12) + "px")
            .style("top", (event.pageY - 28) + "px");
    })
    .on("mouseout", () => {
        tooltip.style("opacity", 0);
    });

    // Gestione menu a tendina per mostrare/nascondere le etichette
    d3.select("#label-mode").on("change", function() {
        const mode = this.value;
        label.style("display", d => {
            if (mode === "all") return "block";
            if (mode === "none") return "none";
            return d.circle === "EGO" ? "block" : "none";
        });
    });

    // Aggiornamento posizioni ad ogni tick della simulazione
    simulation.on("tick", () => {
        link
            .attr("x1", d => d.source.x)
            .attr("y1", d => d.source.y)
            .attr("x2", d => d.target.x)
            .attr("y2", d => d.target.y);

        node
            .attr("cx", d => d.x)
            .attr("cy", d => d.y);

        label
            .attr("x", d => d.x)
            .attr("y", d => d.y);
    });

    // Funzione di Reconfiguring (Drag dei nodi)
    function drag(sim) {
        function dragstarted(event, d) {
            if (!event.active) sim.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
        }
        function dragged(event, d) {
            d.fx = event.x;
            d.fy = event.y;
        }
        function dragended(event, d) {
            if (!event.active) sim.alphaTarget(0);
            d.fx = null;
            d.fy = null;
        }
        return d3.drag()
            .on("start", dragstarted)
            .on("drag", dragged)
            .on("end", dragended);
    }

}).catch(error => {
    console.error("Errore nel caricamento del dataset:", error);
    d3.select("#network-stats").text("Errore caricamento JSON");
});