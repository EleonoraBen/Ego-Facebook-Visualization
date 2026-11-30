const container = document.getElementById("graph-container");
const width = container.clientWidth;
const height = container.clientHeight;

const svg = d3.select("#graph-container")
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", [0, 0, width, height]);

const g = svg.append("g");

// Configurazione Zoom & Pan (disabilitiamo lo zoom su doppio click per usarlo nella compressione cluster)
const zoom = d3.zoom()
    .scaleExtent([0.2, 5])
    .on("zoom", (event) => {
        g.attr("transform", event.transform);
    });

svg.call(zoom).on("dblclick.zoom", null);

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

// Layer ordinati per mantenere sempre i nodi sopra gli archi e le etichette in primo piano
const linksLayer = g.append("g").attr("class", "links-layer");
const nodesLayer = g.append("g").attr("class", "nodes-layer");
const labelsLayer = g.append("g").attr("class", "labels-layer");

d3.json("dataset/egoNetwork.json").then(data => {
    const rawNodes = data.nodes;
    const rawEdges = data.edges;

    // Indicizzazione dei nodi grezzi e raggruppamento per cerchia
    const nodeById = new Map();
    const circlesMap = new Map(); // circleName -> array di nodi
    let egoRawNode = null;

    rawNodes.forEach(n => {
        nodeById.set(n.id, n);
        if (n.circle === "EGO") {
            egoRawNode = n;
        } else {
            if (!circlesMap.has(n.circle)) {
                circlesMap.set(n.circle, []);
            }
            circlesMap.get(n.circle).push(n);
        }
    });

    // Ordina le cerchie nominali per numero di membri decrescente (escludendo "Nessuna cerchia")
    const namedCircles = Array.from(circlesMap.keys())
        .filter(c => c !== "Nessuna cerchia")
        .sort((a, b) => circlesMap.get(b).length - circlesMap.get(a).length);

    // Top 12 cerchie principali (avranno 12 colori univoci) e cerchie minori
    const top12Circles = namedCircles.slice(0, 12);
    const top12Set = new Set(top12Circles);

    // Lista completa ordinata per la visualizzazione (Top 12 -> Minori -> Nessuna cerchia)
    const allCircleNames = [
        ...namedCircles,
        ...(circlesMap.has("Nessuna cerchia") ? ["Nessuna cerchia"] : [])
    ];

    const maxCircleSize = d3.max(allCircleNames, c => circlesMap.get(c).length) || 1;

    // Set delle cerchie attualmente espanse (inizialmente vuoto: tutte compresse in supernodi)
    const expandedCircles = new Set();

    // Cache delle posizioni (x, y) per transizioni fluide durante espansione/compressione
    const positionCache = new Map();

    // Palette personalizzata a 12 tinte distinguibili (9 cromatiche di Berlin & Kay + 3 tinte complementari morbide)
    const customTop12Colors = [
        "#e05263", // 1. Rosso
        "#3b82f6", // 2. Blu
        "#4caf50", // 3. Verde
        "#fb8c00", // 4. Arancione
        "#7e57c2", // 5. Viola
        "#f2c94c", // 6. Giallo
        "#26c6da", // 7. Ciano
        "#f48fb1", // 8. Rosa
        "#8d6e63", // 9. Marrone
        "#aed581", // 10. Verde lime
        "#9fa8da", // 11. Indaco / Pervinca
        "#ffab91"  // 12. Pesca / Corallo chiaro
    ];

    const circleScale = d3.scaleOrdinal(customTop12Colors).domain(top12Circles);

    // Scala radice quadrata per rendere l'AREA del supernodo proporzionale al numero di membri
    const supernodeRadiusScale = d3.scaleSqrt()
        .domain([1, maxCircleSize])
        .range([13, 38]);

    function getNodeColor(d) {
        if (d.circle === "EGO") return "#0f172a";              // Nero/Antracite profondo per il fulcro Ego
        if (d.circle === "Nessuna cerchia") return "#475569"; // Grigio scuro per utenti senza cerchia
        if (top12Set.has(d.circle)) return circleScale(d.circle); // 12 tinte univoche per le cerchie principali
        return "#cbd5e1";                                       // Grigio chiaro uniforme per le cerchie minori
    }

    function getNodeRadius(d) {
        if (d.circle === "EGO") return 20;
        if (d.isSupernode) return supernodeRadiusScale(d.memberCount);
        return 6;
    }

    // Costruisce dinamicamente i nodi e gli archi visibili in base a `expandedCircles`
    function buildVisibleGraph() {
        const visibleNodes = [];
        const visibleLinks = [];

        // 1. Nodo Ego sempre presente
        const egoPos = positionCache.get(egoRawNode.id) || { x: width / 2, y: height / 2 };
        visibleNodes.push({
            ...egoRawNode,
            isSupernode: false,
            x: egoPos.x,
            y: egoPos.y
        });

        // 2. Nodi delle cerchie (Supernodi o singoli Alters)
        allCircleNames.forEach((circleName, idx) => {
            const members = circlesMap.get(circleName);
            const clusterId = `cluster_${circleName}`;

            if (!expandedCircles.has(circleName)) {
                // Cerchia compressa -> crea Supernodo
                let initPos = positionCache.get(clusterId);
                if (!initPos) {
                    // Se era appena stata compressa, calcola il baricentro dei suoi membri
                    const memberPositions = members
                        .map(m => positionCache.get(m.id))
                        .filter(Boolean);
                    if (memberPositions.length > 0) {
                        initPos = {
                            x: d3.mean(memberPositions, p => p.x),
                            y: d3.mean(memberPositions, p => p.y)
                        };
                    } else {
                        // Disposizione iniziale a raggiera attorno all'Ego
                        const angle = (2 * Math.PI * idx) / allCircleNames.length;
                        initPos = {
                            x: width / 2 + 180 * Math.cos(angle),
                            y: height / 2 + 180 * Math.sin(angle)
                        };
                    }
                }

                visibleNodes.push({
                    id: clusterId,
                    label: `${circleName} (${members.length})`,
                    circle: circleName,
                    isSupernode: true,
                    memberCount: members.length,
                    x: initPos.x,
                    y: initPos.y
                });

                // Collegamento diretto tra EGO e il Supernodo
                visibleLinks.push({
                    source: egoRawNode.id,
                    target: clusterId,
                    value: 2,
                    isClusterLink: true,
                    bundleCount: members.length
                });
            } else {
                // Cerchia espansa -> inserisci i singoli nodi membri
                const parentPos = positionCache.get(clusterId) || { x: width / 2, y: height / 2 };

                members.forEach((m, mIdx) => {
                    let mPos = positionCache.get(m.id);
                    if (!mPos) {
                        // Apertura radiale attorno alla posizione del supernodo
                        const angle = (2 * Math.PI * mIdx) / members.length;
                        mPos = {
                            x: parentPos.x + 25 * Math.cos(angle),
                            y: parentPos.y + 25 * Math.sin(angle)
                        };
                    }
                    visibleNodes.push({
                        ...m,
                        isSupernode: false,
                        x: mPos.x,
                        y: mPos.y
                    });
                });
            }
        });

        // Funzione che mappa un ID utente al suo nodo visibile (se stesso o il suo supernodo)
        function getRepresentativeId(rawId) {
            if (rawId === egoRawNode.id) return egoRawNode.id;
            const rawNode = nodeById.get(rawId);
            if (!rawNode) return null;
            return expandedCircles.has(rawNode.circle) ? rawId : `cluster_${rawNode.circle}`;
        }

        // 3. Aggregazione e deduplicazione degli archi
        const edgeBundles = new Map();

        rawEdges.forEach(e => {
            const repS = getRepresentativeId(e.source);
            const repT = getRepresentativeId(e.target);
            if (!repS || !repT || repS === repT) return; // Ignora archi interni ai supernodi compressi

            // I link EGO -> Supernodo sono già stati creati sopra
            if (e.value === 2 && (repS.startsWith("cluster_") || repT.startsWith("cluster_"))) {
                return;
            }

            const key = [repS, repT].sort().join("||");
            if (!edgeBundles.has(key)) {
                edgeBundles.set(key, {
                    source: repS,
                    target: repT,
                    value: e.value,
                    bundleCount: 1,
                    isInterCluster: e.value === 1 && (repS.startsWith("cluster_") || repT.startsWith("cluster_"))
                });
            } else {
                edgeBundles.get(key).bundleCount += 1;
            }
        });

        edgeBundles.forEach(linkObj => visibleLinks.push(linkObj));

        // Calcolo del grado visibile per ciascun nodo
        const degreeMap = new Map();
        visibleNodes.forEach(n => degreeMap.set(n.id, 0));
        visibleLinks.forEach(l => {
            degreeMap.set(l.source, (degreeMap.get(l.source) || 0) + 1);
            degreeMap.set(l.target, (degreeMap.get(l.target) || 0) + 1);
        });
        visibleNodes.forEach(n => n.visibleDegree = degreeMap.get(n.id) || 0);

        return { visibleNodes, visibleLinks };
    }

    // Inizializzazione simulazione Force-Directed
    const simulation = d3.forceSimulation()
        .force("link", d3.forceLink()
            .id(d => d.id)
            .distance(d => {
                if (d.isClusterLink) return 190;   // Distanza Ego -> Supernodo
                if (d.value === 2) return 220;     // Distanza Ego -> Nodo singolo espanso
                if (d.isInterCluster) return 140;  // Distanza tra cluster diversi
                return 40;                         // Distanza stretta intra-cerchia (compatta i cluster)
            })
            .strength(d => {
                if (d.isClusterLink) return 0.35;
                if (d.value === 2) return 0.05;
                if (d.isInterCluster) return 0.08;
                return 0.7;
            })
        )
        .force("charge", d3.forceManyBody().strength(d => d.isSupernode ? -320 : -90))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius(d => getNodeRadius(d) + 5));

    let currentNodes = [];
    let currentLinks = [];

    function updateGraph() {
        // Salva le posizioni correnti prima di ricostruire
        currentNodes.forEach(n => {
            if (n.x !== undefined && n.y !== undefined) {
                positionCache.set(n.id, { x: n.x, y: n.y });
            }
        });

        const { visibleNodes, visibleLinks } = buildVisibleGraph();
        currentNodes = visibleNodes;
        currentLinks = visibleLinks;

        // Aggiorna badge informativo
        d3.select("#network-stats").text(
            `${visibleNodes.length} Nodi visibili (${expandedCircles.size}/${allCircleNames.length} cerchie espanse) | ${visibleLinks.length} Legami`
        );

        // 1. Rendering Archi
        const linkSelection = linksLayer
            .selectAll("line")
            .data(visibleLinks, d => `${d.source}-${d.target}`);

        linkSelection.exit().remove();

        const linkEnter = linkSelection.enter()
            .append("line")
            .attr("class", d => d.isInterCluster ? "link link-inter-cluster" : "link");

        const linkMerged = linkEnter.merge(linkSelection)
            .attr("stroke-width", d => {
                if (d.isClusterLink) return Math.min(1.5 + Math.sqrt(d.bundleCount) * 0.4, 6);
                if (d.isInterCluster) return Math.min(1 + Math.log2(d.bundleCount) * 0.6, 4);
                return d.value === 2 ? 1.1 : 0.8;
            })
            .attr("stroke-opacity", d => {
                if (d.isClusterLink) return 0.5;
                if (d.value === 2) return 0.16;
                if (d.isInterCluster) return 0.35;
                return 0.45;
            });

        // 2. Rendering Nodi
        const nodeSelection = nodesLayer
            .selectAll("circle")
            .data(visibleNodes, d => d.id);

        nodeSelection.exit().remove();

        const nodeEnter = nodeSelection.enter()
            .append("circle")
            .attr("class", d => {
                if (d.circle === "EGO") return "node node-ego";
                if (d.isSupernode) return "node node-supernode";
                return "node";
            })
            .attr("r", d => getNodeRadius(d))
            .attr("fill", d => getNodeColor(d))
            .call(drag(simulation))
            .on("click", (event, d) => {
                if (event.defaultPrevented) return; // Ignora se era un trascinamento (drag)
                if (d.isSupernode) {
                    // Espandi il supernodo cliccato
                    positionCache.set(d.id, { x: d.x, y: d.y });
                    expandedCircles.add(d.circle);
                    tooltip.style("opacity", 0);
                    updateGraph();
                }
            })
            .on("dblclick", (event, d) => {
                // Doppio click su un membro di una cerchia espansa -> comprimi di nuovo in supernodo
                if (!d.isSupernode && d.circle !== "EGO" && expandedCircles.has(d.circle)) {
                    expandedCircles.delete(d.circle);
                    tooltip.style("opacity", 0);
                    updateGraph();
                }
            })
            .on("mouseover", (event, d) => {
                if (d.isSupernode) {
                    tooltip.style("opacity", 1).html(`
                        <strong>Cerchia: ${d.circle}</strong><br>
                        Utenti nel gruppo: <strong>${d.memberCount}</strong><br>
                        Connessioni esterne: ${d.visibleDegree}
                        <span class="tooltip-hint">Clicca per espandere il cluster</span>
                    `);
                } else if (d.circle === "EGO") {
                    tooltip.style("opacity", 1).html(`
                        <strong>${d.label}</strong> (Fulcro della rete)<br>
                        Cerchie sociali totali: ${allCircleNames.length}
                    `);
                } else {
                    tooltip.style("opacity", 1).html(`
                        <strong>${d.label}</strong> (ID: ${d.id})<br>
                        Cerchia: <strong>${d.circle}</strong><br>
                        Connessioni visibili: ${d.visibleDegree}
                        <span class="tooltip-hint">Doppio click per comprimere la cerchia</span>
                    `);
                }
            })
            .on("mousemove", (event) => {
                tooltip
                    .style("left", (event.pageX + 12) + "px")
                    .style("top", (event.pageY - 28) + "px");
            })
            .on("mouseout", () => {
                tooltip.style("opacity", 0);
            });

        const nodeMerged = nodeEnter.merge(nodeSelection);

        // 3. Rendering Etichette
        const labelSelection = labelsLayer
            .selectAll("text")
            .data(visibleNodes, d => d.id);

        labelSelection.exit().remove();

        const labelEnter = labelSelection.enter()
            .append("text")
            .attr("class", d => {
                if (d.circle === "EGO") return "node-label ego-label";
                if (d.isSupernode) return "node-label supernode-label";
                return "node-label";
            })
            .attr("dx", d => getNodeRadius(d) + 5)
            .attr("dy", 4)
            .text(d => d.label);

        const labelMerged = labelEnter.merge(labelSelection)
            .text(d => d.label);

        applyLabelVisibility(labelMerged);

        // Aggiorna la simulazione fisica
        simulation.nodes(visibleNodes);
        simulation.force("link").links(visibleLinks);
        simulation.alpha(0.75).restart();

        simulation.on("tick", () => {
            linkMerged
                .attr("x1", d => d.source.x)
                .attr("y1", d => d.source.y)
                .attr("x2", d => d.target.x)
                .attr("y2", d => d.target.y);

            nodeMerged
                .attr("cx", d => d.x)
                .attr("cy", d => d.y);

            labelMerged
                .attr("x", d => d.x)
                .attr("y", d => d.y);
        });
    }

    function applyLabelVisibility(selection) {
        const mode = d3.select("#label-mode").property("value");
        selection.style("display", d => {
            if (mode === "all") return "block";
            if (mode === "none") return "none";
            return (d.circle === "EGO" || d.isSupernode) ? "block" : "none";
        });
    }

    // Eventi UI della toolbar
    d3.select("#label-mode").on("change", () => {
        applyLabelVisibility(labelsLayer.selectAll("text"));
    });

    d3.select("#expand-all").on("click", () => {
        allCircleNames.forEach(c => expandedCircles.add(c));
        updateGraph();
    });

    d3.select("#collapse-all").on("click", () => {
        expandedCircles.clear();
        updateGraph();
    });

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

    // Avvio primo rendering
    updateGraph();

}).catch(error => {
    console.error("Errore nel caricamento del dataset:", error);
    d3.select("#network-stats").text("Errore caricamento JSON");
});