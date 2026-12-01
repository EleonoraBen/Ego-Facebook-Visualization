const container = document.getElementById("graph-container");
const width = container.clientWidth;
const height = container.clientHeight;

const svg = d3.select("#graph-container")
    .append("svg")
    .attr("width", "100%")
    .attr("height", "100%")
    .attr("viewBox", [0, 0, width, height]);

const g = svg.append("g");

// Configurazione Zoom & Pan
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

// Gestione apertura/chiusura legenda a tendina
d3.select("#legend-toggle").on("click", () => {
    const panel = d3.select("#legend-panel");
    const isCollapsed = panel.classed("collapsed");
    panel.classed("collapsed", !isCollapsed);
    d3.select("#legend-arrow").text(isCollapsed ? "▾" : "▸");
});

const tooltip = d3.select("#tooltip");

// Layer ordinati
const linksLayer = g.append("g").attr("class", "links-layer");
const nodesLayer = g.append("g").attr("class", "nodes-layer");
const labelsLayer = g.append("g").attr("class", "labels-layer");

d3.json("dataset/egoNetwork.json").then(data => {
    const rawNodes = data.nodes;

    // Indicizzazione dei nodi grezzi e raggruppamento per cerchia
    const nodeById = new Map();
    const circlesMap = new Map();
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

    // Deduplicazione degli archi non orientati (es. (u, v) e (v, u) presenti nel dataset SNAP)
    const uniqueEdgesMap = new Map();
    data.edges.forEach(e => {
        if (e.source === e.target) return;
        if (!nodeById.has(e.source) || !nodeById.has(e.target)) return;

        const key = [String(e.source), String(e.target)].sort().join("||");
        if (!uniqueEdgesMap.has(key)) {
            uniqueEdgesMap.set(key, { ...e });
        } else if (e.value === 2) {
            uniqueEdgesMap.get(key).value = 2;
        }
    });
    const rawEdges = Array.from(uniqueEdgesMap.values());

    // Calcolo del grado totale reale (su archi univoci) per ogni nodo
    const totalDegreeMap = new Map();
    rawNodes.forEach(n => totalDegreeMap.set(n.id, 0));
    rawEdges.forEach(e => {
        totalDegreeMap.set(e.source, (totalDegreeMap.get(e.source) || 0) + 1);
        totalDegreeMap.set(e.target, (totalDegreeMap.get(e.target) || 0) + 1);
    });
    rawNodes.forEach(n => {
        n.totalDegree = totalDegreeMap.get(n.id) || 0;
    });

    // Calcolo range del grado tra i nodi delle cerchie (escluso EGO) per scalare i raggi
    const alterNodes = rawNodes.filter(n => n.circle !== "EGO");
    const minAlterDegree = d3.min(alterNodes, n => n.totalDegree) || 1;
    const maxAlterDegree = Math.max(minAlterDegree + 1, d3.max(alterNodes, n => n.totalDegree) || 2);

    // Ordina le cerchie nominali per numero di membri decrescente
    const namedCircles = Array.from(circlesMap.keys())
        .filter(c => c !== "Nessuna cerchia")
        .sort((a, b) => circlesMap.get(b).length - circlesMap.get(a).length);

    // Top 12 cerchie principali e cerchie minori
    const top12Circles = namedCircles.slice(0, 12);
    const minorCircles = namedCircles.slice(12);
    const top12Set = new Set(top12Circles);

    const allCircleNames = [
        ...namedCircles,
        ...(circlesMap.has("Nessuna cerchia") ? ["Nessuna cerchia"] : [])
    ];

    const maxCircleSize = d3.max(allCircleNames, c => circlesMap.get(c).length) || 1;

    const expandedCircles = new Set();
    const positionCache = new Map();

    // Palette a 12 tinte univoche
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

    // Scala radice quadrata per i supernodi (area proporzionale al numero di membri)
    const supernodeRadiusScale = d3.scaleSqrt()
        .domain([1, maxCircleSize])
        .range([13, 38]);

    // Scala radice quadrata per i singoli nodi (area proporzionale al numero di collegamenti)
    const alterRadiusScale = d3.scaleSqrt()
        .domain([minAlterDegree, maxAlterDegree])
        .range([4.5, 14.5]);

    function getNodeColor(d) {
        if (d.circle === "EGO") return "#0f172a";
        if (d.circle === "Nessuna cerchia") return "#475569";
        if (top12Set.has(d.circle)) return circleScale(d.circle);
        return "#cbd5e1";
    }

    function getNodeRadius(d) {
        if (d.circle === "EGO") return 22;
        if (d.isSupernode) return supernodeRadiusScale(d.memberCount);
        return alterRadiusScale(d.totalDegree || 1);
    }

    // Formatta l'etichetta breve per i supernodi sul grafo (es. "circle 8" -> "C8")
    function formatSupernodeLabel(circleName) {
        return circleName.replace(/^(?:circle|cerchia)[\s_-]*(\d+)$/i, "C$1");
    }

    // Verifica se un arco collega l'Utente Ego (sia a un supernodo sia a un nodo espanso)
    function isEgoLink(d) {
        const sId = typeof d.source === "object" ? d.source.id : d.source;
        const tId = typeof d.target === "object" ? d.target.id : d.target;
        return d.isClusterLink || d.value === 2 || sId === egoRawNode.id || tId === egoRawNode.id;
    }

    function getDefaultLinkOpacity(d) {
        if (d.isClusterLink) return 0.5;
        if (isEgoLink(d)) return 0.3;
        return 0.5;
    }

    // Costruzione della legenda laterale a tendina
    function renderLegend() {
        const legendContent = d3.select("#legend-content");
        legendContent.html("");

        function addSectionTitle(text) {
            legendContent.append("div")
                .attr("class", "legend-section-title")
                .text(text);
        }

        function addLegendRow(labelText, colorHex, countText, circleKey) {
            const item = legendContent.append("div")
                .attr("class", "legend-item")
                .attr("title", circleKey === "EGO"
                    ? "Fulcro della rete sociale"
                    : `Passa il mouse per evidenziare • Clicca per espandere/comprimere "${labelText}"`);

            const left = item.append("div").attr("class", "legend-item-left");
            left.append("span")
                .attr("class", "legend-swatch")
                .style("background-color", colorHex);
            left.append("span")
                .attr("class", "legend-label")
                .text(labelText);

            if (countText !== null) {
                item.append("span")
                    .attr("class", "legend-count")
                    .text(countText);
            }

            item.on("mouseover", () => {
                nodesLayer.selectAll("circle")
                    .style("opacity", d => d.circle === circleKey ? 1 : 0.15);
                labelsLayer.selectAll("text")
                    .style("opacity", d => d.circle === circleKey ? 1 : 0.15);
                linksLayer.selectAll("line")
                    .style("stroke-opacity", d => {
                        if (circleKey === "EGO" && isEgoLink(d)) return 0.75;
                        return 0.06;
                    });
            })
            .on("mouseout", () => {
                resetHighlight();
            });

            if (circleKey !== "EGO") {
                item.on("click", () => {
                    if (expandedCircles.has(circleKey)) {
                        expandedCircles.delete(circleKey);
                    } else {
                        expandedCircles.add(circleKey);
                    }
                    updateGraph();
                });
            }
        }

        addSectionTitle("Ruoli Strutturali");
        addLegendRow(egoRawNode.label, "#0f172a", null, "EGO");
        if (circlesMap.has("Nessuna cerchia")) {
            addLegendRow("Nessuna cerchia", "#475569", `(${circlesMap.get("Nessuna cerchia").length})`, "Nessuna cerchia");
        }

        addSectionTitle(`Top ${top12Circles.length} Cerchie Principali`);
        top12Circles.forEach(c => {
            addLegendRow(c, circleScale(c), `(${circlesMap.get(c).length})`, c);
        });

        if (minorCircles.length > 0) {
            addSectionTitle(`Cerchie Minori (${minorCircles.length})`);
            minorCircles.forEach(c => {
                addLegendRow(c, "#cbd5e1", `(${circlesMap.get(c).length})`, c);
            });
        }
    }

    function resetHighlight() {
        nodesLayer.selectAll("circle").style("opacity", 1);
        labelsLayer.selectAll("text").style("opacity", 1);
        linksLayer.selectAll("line").style("stroke-opacity", d => getDefaultLinkOpacity(d));
    }

    // Costruisce dinamicamente i nodi e gli archi visibili
    function buildVisibleGraph() {
        const visibleNodes = [];
        const visibleLinks = [];

        const egoPos = positionCache.get(egoRawNode.id) || { x: width / 2, y: height / 2 };
        visibleNodes.push({
            ...egoRawNode,
            isSupernode: false,
            x: egoPos.x,
            y: egoPos.y
        });

        allCircleNames.forEach((circleName, idx) => {
            const members = circlesMap.get(circleName);
            const clusterId = `cluster_${circleName}`;

            if (!expandedCircles.has(circleName)) {
                let initPos = positionCache.get(clusterId);
                if (!initPos) {
                    const memberPositions = members
                        .map(m => positionCache.get(m.id))
                        .filter(Boolean);
                    if (memberPositions.length > 0) {
                        initPos = {
                            x: d3.mean(memberPositions, p => p.x),
                            y: d3.mean(memberPositions, p => p.y)
                        };
                    } else {
                        const angle = (2 * Math.PI * idx) / allCircleNames.length;
                        initPos = {
                            x: width / 2 + 180 * Math.cos(angle),
                            y: height / 2 + 180 * Math.sin(angle)
                        };
                    }
                }

                visibleNodes.push({
                    id: clusterId,
                    label: formatSupernodeLabel(circleName),
                    circle: circleName,
                    isSupernode: true,
                    memberCount: members.length,
                    x: initPos.x,
                    y: initPos.y
                });

                visibleLinks.push({
                    source: egoRawNode.id,
                    target: clusterId,
                    value: 2,
                    isClusterLink: true,
                    bundleCount: members.length
                });
            } else {
                const parentPos = positionCache.get(clusterId) || { x: width / 2, y: height / 2 };

                members.forEach((m, mIdx) => {
                    let mPos = positionCache.get(m.id);
                    if (!mPos) {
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

        function getRepresentativeId(rawId) {
            if (rawId === egoRawNode.id) return egoRawNode.id;
            const rawNode = nodeById.get(rawId);
            if (!rawNode) return null;
            return expandedCircles.has(rawNode.circle) ? rawId : `cluster_${rawNode.circle}`;
        }

        const edgeBundles = new Map();

        rawEdges.forEach(e => {
            const repS = getRepresentativeId(e.source);
            const repT = getRepresentativeId(e.target);
            if (!repS || !repT || repS === repT) return;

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

        const degreeMap = new Map();
        visibleNodes.forEach(n => degreeMap.set(n.id, 0));
        visibleLinks.forEach(l => {
            degreeMap.set(l.source, (degreeMap.get(l.source) || 0) + 1);
            degreeMap.set(l.target, (degreeMap.get(l.target) || 0) + 1);
        });
        visibleNodes.forEach(n => n.visibleDegree = degreeMap.get(n.id) || 0);

        return { visibleNodes, visibleLinks };
    }

    const simulation = d3.forceSimulation()
        .force("link", d3.forceLink()
            .id(d => d.id)
            .distance(d => {
                if (d.isClusterLink) return 190;
                if (d.value === 2) return 220;
                if (d.isInterCluster) return 140;
                return 45;
            })
            .strength(d => {
                if (d.isClusterLink) return 0.35;
                if (d.value === 2) return 0.05;
                if (d.isInterCluster) return 0.08;
                return 0.7;
            })
        )
        .force("charge", d3.forceManyBody().strength(d => d.isSupernode ? -320 : -95))
        .force("center", d3.forceCenter(width / 2, height / 2))
        .force("collide", d3.forceCollide().radius(d => getNodeRadius(d) + (d.isSupernode ? 5 : 3)));

    let currentNodes = [];
    let currentLinks = [];

    function updateGraph() {
        currentNodes.forEach(n => {
            if (n.x !== undefined && n.y !== undefined) {
                positionCache.set(n.id, { x: n.x, y: n.y });
            }
        });

        const { visibleNodes, visibleLinks } = buildVisibleGraph();
        currentNodes = visibleNodes;
        currentLinks = visibleLinks;

        d3.select("#network-stats").text(
            `${visibleNodes.length} Nodi visibili (${expandedCircles.size}/${allCircleNames.length} cerchie espanse) | ${visibleLinks.length} Legami`
        );

        // 1. Rendering Archi
        const linkSelection = linksLayer
            .selectAll("line")
            .data(visibleLinks, d => `${d.source}-${d.target}`);

        linkSelection.exit().remove();

        const linkEnter = linkSelection.enter()
            .append("line");

        const linkMerged = linkEnter.merge(linkSelection)
            .attr("class", d => isEgoLink(d) ? "link link-ego" : "link link-alter")
            .attr("stroke-width", d => {
                if (d.isClusterLink) return Math.min(1.5 + Math.sqrt(d.bundleCount) * 0.4, 6);
                if (d.isInterCluster) return Math.min(1 + Math.log2(d.bundleCount) * 0.6, 4);
                return isEgoLink(d) ? 1.15 : 0.9;
            })
            .attr("stroke-opacity", d => getDefaultLinkOpacity(d));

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
                if (event.defaultPrevented) return;
                if (d.isSupernode) {
                    positionCache.set(d.id, { x: d.x, y: d.y });
                    expandedCircles.add(d.circle);
                    tooltip.style("opacity", 0);
                    updateGraph();
                }
            })
            .on("dblclick", (event, d) => {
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
                        Connessioni totali: <strong>${d.totalDegree}</strong><br>
                        Cerchie sociali: ${allCircleNames.length}
                    `);
                } else {
                    const hasGrouped = d.totalDegree > d.visibleDegree;
                    const visibleLine = hasGrouped
                        ? `<br>Connessioni visibili: <strong>${d.visibleDegree}</strong>`
                        : "";
                    tooltip.style("opacity", 1).html(`
                        <strong>${d.label}</strong> (ID: ${d.id})<br>
                        Cerchia: <strong>${d.circle}</strong><br>
                        Connessioni totali: <strong>${d.totalDegree}</strong>${visibleLine}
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
        resetHighlight();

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
            .attr("dx", d => getNodeRadius(d) + 5)
            .text(d => d.label);

        applyLabelVisibility(labelMerged);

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

    renderLegend();
    updateGraph();

}).catch(error => {
    console.error("Errore nel caricamento del dataset:", error);
    d3.select("#network-stats").text("Errore caricamento JSON");
});