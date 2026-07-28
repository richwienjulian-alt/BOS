/* Mission BOS - Build 009N.7
   Very subtle representative civilian connectivity lines.
   No particles, candidate paths, labels or random effects.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;

  function finite(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function copy(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function findById(items, id) {
    for (var i = 0; i < (items || []).length; i += 1) {
      var item = items[i];
      if (item && (item.id === id || item.referenceId === id)) return item;
    }
    return null;
  }

  function finitePosition(position) {
    return !!position && isFinite(Number(position.x)) && isFinite(Number(position.y)) && isFinite(Number(position.z));
  }

  function createManifest(plan, renderedLines) {
    var expected = plan.expectedCounts || {};
    var visualization = plan.visualization || {};
    var actual = {
      weakCivilianLines: renderedLines,
      particles: visualization.particlesAllowed === true ? 1 : 0,
      candidateLines: visualization.candidateLinesAllowed === true ? 1 : 0,
      worldLabels: visualization.labelsInWorldAllowed === true ? 1 : 0
    };
    var passed = actual.weakCivilianLines === Number(expected.defaultWeakLines || 0) &&
      actual.particles === 0 && actual.candidateLines === 0 && actual.worldLabels === 0;
    return {
      title: "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RENDER MANIFEST",
      actual: actual,
      expected: expected,
      status: passed ? "PASSED" : "FAILED",
      lines: [
        "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RENDER MANIFEST",
        "Weak civilian lines: " + actual.weakCivilianLines + " / " + Number(expected.defaultWeakLines || 0),
        "Particles: " + actual.particles + " / 0",
        "Candidate lines: " + actual.candidateLines + " / 0",
        "World labels: " + actual.worldLabels + " / 0",
        "RENDER MANIFEST: " + (passed ? "PASSED" : "FAILED")
      ]
    };
  }

  function logManifest(manifest) {
    var method = manifest.status === "PASSED" ? "log" : "error";
    console.group(manifest.title);
    manifest.lines.slice(1).forEach(function (line) { console[method](line); });
    console.groupEnd();
  }

  function emptySafety() {
    return {
      title: "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RENDERER SAFETY",
      dependencyErrors: 0,
      endpointResolutionErrors: 0,
      towerReferenceErrors: 0,
      lineCountErrors: 0,
      sourceMutationErrors: 0,
      candidateLineErrors: 0,
      particleErrors: 0,
      status: "PASSED",
      failed: false,
      errors: []
    };
  }

  function logSafety(safety) {
    var method = safety.status === "PASSED" ? "log" : "error";
    console.group(safety.title);
    console[method]("Dependency errors: " + safety.dependencyErrors);
    console[method]("Endpoint resolution errors: " + safety.endpointResolutionErrors);
    console[method]("Tower reference errors: " + safety.towerReferenceErrors);
    console[method]("Line count errors: " + safety.lineCountErrors);
    console[method]("Source mutation errors: " + safety.sourceMutationErrors);
    console[method]("Candidate line errors: " + safety.candidateLineErrors);
    console[method]("Particle errors: " + safety.particleErrors);
    console[method]("STATUS: " + safety.status);
    if (safety.errors.length) console.error(safety.errors);
    console.groupEnd();
  }

  function createFailedRuntime(message, plan) {
    var manifest = createManifest(plan || { expectedCounts: {} }, 0);
    manifest.status = "FAILED";
    manifest.lines[manifest.lines.length - 1] = "RENDER MANIFEST: FAILED";
    logManifest(manifest);
    var safety = emptySafety();
    safety.dependencyErrors = 1;
    safety.status = "FAILED";
    safety.failed = true;
    safety.errors.push(message || "Civilian connectivity renderer initialization failed.");
    logSafety(safety);
    return {
      root: null,
      groups: {},
      update: function () {},
      setSelectedEndpoint: function () {},
      setSelectedTower: function () {},
      clearSelection: function () {},
      reset: function () {},
      dispose: function () {},
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copy(safety); }
    };
  }

  function create(options) {
    options = options || {};
    var scene = options.scene;
    var layout = options.layout;
    var plan = options.plan;
    var connectivityRuntime = options.connectivityRuntime;
    var trafficRuntime = options.trafficRuntime;
    var pedestrianRuntime = options.pedestrianRuntime;

    if (!scene || !layout || !plan || !connectivityRuntime || !trafficRuntime || !pedestrianRuntime ||
        typeof connectivityRuntime.getAssociation !== "function") {
      return createFailedRuntime("Civilian connectivity renderer dependencies are missing.", plan);
    }

    var visualization = plan.visualization || {};
    var representative = plan.representativeConnectivity || {};
    var root = new THREE.Group();
    root.name = "REPRESENTATIVE_CIVILIAN_CONNECTIVITY_ROOT";
    var lineGroup = new THREE.Group();
    lineGroup.name = "RepresentativeCivilianLinks";
    root.add(lineGroup);
    scene.add(root);

    var towersById = Object.create(null);
    (layout.mobileTowers || []).forEach(function (tower) { towersById[tower.id] = tower; });
    var linesByEndpointId = Object.create(null);
    var lineStates = [];

    (representative.endpoints || []).forEach(function (definition) {
      var geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0)
      ]);
      var material = new THREE.LineBasicMaterial({
        color: visualization.lineColor || "#9db8c8",
        transparent: true,
        opacity: finite(visualization.defaultOpacity, 0.09),
        depthWrite: false,
        depthTest: true
      });
      var line = new THREE.Line(geometry, material);
      line.name = "REPRESENTATIVE_LINK_" + definition.id;
      line.frustumCulled = false;
      line.renderOrder = 8;
      line.visible = false;
      lineGroup.add(line);
      var state = { definition: definition, line: line, geometry: geometry, material: material };
      lineStates.push(state);
      linesByEndpointId[definition.id] = state;
    });

    var selectedEndpointId = null;
    var selectedTowerId = null;
    var safetyAccumulator = 0;
    var disposed = false;
    var failed = false;
    var manifest = createManifest(plan, lineStates.length);
    logManifest(manifest);
    var safety = emptySafety();
    if (manifest.status !== "PASSED") failed = true;

    function endpointObject(definition) {
      if (definition.kind === "civilian-vehicle") {
        var vehicle = trafficRuntime.vehiclesById && trafficRuntime.vehiclesById[definition.referenceId];
        return vehicle && vehicle.mesh ? vehicle.mesh : null;
      }
      return pedestrianRuntime.personsById && pedestrianRuntime.personsById[definition.referenceId] || null;
    }

    function writeLinePositions(geometry, start, end) {
      var attribute = geometry.getAttribute("position");
      if (!attribute || !attribute.array || attribute.array.length < 6) return false;
      attribute.array[0] = start.x;
      attribute.array[1] = start.y;
      attribute.array[2] = start.z;
      attribute.array[3] = end.x;
      attribute.array[4] = end.y;
      attribute.array[5] = end.z;
      attribute.needsUpdate = true;
      if (geometry.computeBoundingSphere) geometry.computeBoundingSphere();
      return true;
    }

    function updateLine(state) {
      var association = connectivityRuntime.getAssociation(state.definition.id);
      var sourceObject = endpointObject(state.definition);
      var tower = association && association.servingTowerId ? towersById[association.servingTowerId] : null;
      if (!association || !association.active || !sourceObject || !sourceObject.position || !tower || !tower.worldRect) {
        state.line.visible = false;
        return;
      }
      var start = {
        x: Number(sourceObject.position.x),
        y: Number(sourceObject.position.y) + finite(visualization.lineHeightOffset, 1.35),
        z: Number(sourceObject.position.z)
      };
      var end = {
        x: Number(tower.worldRect.x),
        y: finite(visualization.towerEndpointHeightOffset, 10.8),
        z: Number(tower.worldRect.z)
      };
      if (!finitePosition(start) || !finitePosition(end) || !writeLinePositions(state.geometry, start, end)) {
        state.line.visible = false;
        return;
      }
      var selectionActive = !!selectedEndpointId || !!selectedTowerId;
      var selected = selectedEndpointId === state.definition.id ||
        (!!selectedTowerId && association.servingTowerId === selectedTowerId);
      state.material.opacity = selectionActive
        ? (selected ? finite(visualization.selectedOpacity, 0.58) : finite(visualization.unselectedOpacityWhileSelectionActive, 0.045))
        : finite(visualization.defaultOpacity, 0.09);
      state.material.color.set(selected ? (visualization.selectedLineColor || "#d8f4ff") : (visualization.lineColor || "#9db8c8"));
      state.line.visible = visualization.defaultVisible !== false;
    }

    function runSafetyCheck(initial) {
      var next = emptySafety();
      var connectivitySafety = connectivityRuntime.getSafetyStatus && connectivityRuntime.getSafetyStatus();
      if (!connectivitySafety || connectivitySafety.status !== "PASSED") {
        next.dependencyErrors += 1;
        next.errors.push("Representative Civilian Connectivity runtime is not safe.");
      }
      if (lineStates.length !== Number((plan.expectedCounts || {}).defaultWeakLines || 0)) {
        next.lineCountErrors += 1;
        next.errors.push("Unexpected representative line count.");
      }
      lineStates.forEach(function (state) {
        var association = connectivityRuntime.getAssociation(state.definition.id);
        var sourceObject = endpointObject(state.definition);
        if (!association || !association.active || !sourceObject || !sourceObject.position || !finitePosition(sourceObject.position)) {
          next.endpointResolutionErrors += 1;
          next.errors.push("Endpoint could not be resolved: " + state.definition.id);
        }
        if (!association || !association.servingTowerId || !towersById[association.servingTowerId]) {
          next.towerReferenceErrors += 1;
          next.errors.push("Serving tower could not be resolved: " + state.definition.id);
        }
      });
      if (lineGroup.children.length !== lineStates.length) {
        next.lineCountErrors += 1;
        next.errors.push("Line group changed during runtime.");
      }
      if (visualization.candidateLinesAllowed !== false) next.candidateLineErrors += 1;
      if (visualization.particlesAllowed !== false) next.particleErrors += 1;
      if (next.errors.length || failed) {
        next.status = "FAILED";
        next.failed = true;
        failed = true;
        root.visible = false;
      }
      safety = next;
      if (initial || safety.failed) logSafety(safety);
    }

    function update(delta) {
      if (disposed || failed) return;
      lineStates.forEach(updateLine);
      safetyAccumulator += Math.max(0, Math.min(finite(delta, 0), 0.25));
      if (safetyAccumulator >= SAFETY_INTERVAL_SECONDS) {
        safetyAccumulator %= SAFETY_INTERVAL_SECONDS;
        runSafetyCheck(false);
      }
    }

    function clearSelection() {
      selectedEndpointId = null;
      selectedTowerId = null;
    }

    function reset() {
      clearSelection();
      lineStates.forEach(function (state) {
        state.material.opacity = finite(visualization.defaultOpacity, 0.09);
        state.material.color.set(visualization.lineColor || "#9db8c8");
      });
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      if (root.parent) root.parent.remove(root);
      lineStates.forEach(function (state) {
        if (state.geometry && state.geometry.dispose) state.geometry.dispose();
        if (state.material && state.material.dispose) state.material.dispose();
      });
      lineStates.length = 0;
    }

    runSafetyCheck(true);

    return {
      root: root,
      groups: { civilianLinks: lineGroup },
      linesByEndpointId: linesByEndpointId,
      update: update,
      setSelectedEndpoint: function (endpointId) {
        selectedEndpointId = linesByEndpointId[endpointId] ? endpointId : null;
        selectedTowerId = null;
      },
      setSelectedTower: function (towerId) {
        selectedTowerId = towersById[towerId] ? towerId : null;
        selectedEndpointId = null;
      },
      clearSelection: clearSelection,
      reset: reset,
      dispose: dispose,
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); }
    };
  }

  window.MissionBosCivilianConnectivityRenderer = { create: create };
})();
