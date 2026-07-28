/* Mission BOS - Build 009N.7
   Representative Civilian Connectivity - deterministic sidecar association runtime.

   Reuses MissionBosNetworkRadioModel and the frozen Network Association V3 model.
   No modules. No fetch. No runtime randomness.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;
  var EPSILON = 1e-9;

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
      if (item && (item.id === id || item.referenceId === id || item.towerId === id)) return item;
    }
    return null;
  }

  function finitePosition(position) {
    return !!position && isFinite(Number(position.x)) && isFinite(Number(position.z));
  }

  function sourceSignature(layout, trafficPlan, pedestrianPlan, associationPlan, cellLoadPlan, capacityPlan, explorationInterfacePlan, plan) {
    return JSON.stringify({
      towers: (layout.mobileTowers || []).map(function (tower) {
        return { id: tower.id, worldRect: tower.worldRect, height: tower.height };
      }),
      trafficVehicles: (trafficPlan.vehicles || []).map(function (vehicle) {
        return { id: vehicle.id, routeId: vehicle.routeId, speed: vehicle.speed, startDistance: vehicle.startDistance };
      }),
      pedestrianDefinitions: (pedestrianPlan.pedestrians || []).map(function (person) {
        return {
          id: person.id,
          routeId: person.routeId,
          speed: person.speed,
          startDistance: person.startDistance,
          initialDirection: person.initialDirection
        };
      }),
      associationModel: associationPlan.selectionModel,
      associationTowers: associationPlan.towers,
      cellLoadPhase: cellLoadPlan.phase,
      capacityPhase: capacityPlan.phase,
      explorationPhase: explorationInterfacePlan.phase,
      plan: plan
    });
  }

  function createManifest(plan, towerCount) {
    var representative = (plan || {}).representativeConnectivity || {};
    var endpoints = representative.endpoints || [];
    var expected = plan.expectedCounts || {};
    var actual = {
      towers: towerCount,
      representativeEndpoints: endpoints.length,
      representativeVehicles: endpoints.filter(function (item) { return item.kind === "civilian-vehicle"; }).length,
      representativePedestrians: endpoints.filter(function (item) { return item.kind === "civilian-pedestrian"; }).length,
      totalDynamicDemandUnits: endpoints.reduce(function (sum, item) { return sum + finite(item.demandUnits, 0); }, 0),
      fixedServingTowerDefinitions: endpoints.filter(function (item) {
        return Object.prototype.hasOwnProperty.call(item, "servingTowerId") ||
          Object.prototype.hasOwnProperty.call(item, "towerId") ||
          Object.prototype.hasOwnProperty.call(item, "fixedTowerId");
      }).length
    };
    var passed = actual.towers === 5 &&
      actual.representativeEndpoints === Number(expected.representativeEndpoints || 0) &&
      actual.representativeVehicles === Number(expected.representativeVehicles || 0) &&
      actual.representativePedestrians === Number(expected.representativePedestrians || 0) &&
      actual.totalDynamicDemandUnits === Number(expected.totalDynamicDemandUnits || 0) &&
      actual.fixedServingTowerDefinitions === Number(expected.missionSpecificServingTowerDefinitions || 0);
    return {
      title: "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RUNTIME MANIFEST",
      actual: actual,
      expected: expected,
      status: passed ? "PASSED" : "FAILED",
      lines: [
        "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RUNTIME MANIFEST",
        "Towers: " + actual.towers + " / 5",
        "Representative endpoints: " + actual.representativeEndpoints + " / " + Number(expected.representativeEndpoints || 0),
        "Representative vehicles: " + actual.representativeVehicles + " / " + Number(expected.representativeVehicles || 0),
        "Representative pedestrians: " + actual.representativePedestrians + " / " + Number(expected.representativePedestrians || 0),
        "Dynamic civilian demand units: " + actual.totalDynamicDemandUnits + " / " + Number(expected.totalDynamicDemandUnits || 0),
        "Fixed serving-tower definitions: " + actual.fixedServingTowerDefinitions + " / " + Number(expected.missionSpecificServingTowerDefinitions || 0),
        "STATUS: " + (passed ? "PASSED" : "FAILED")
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
      title: "MISSION BOS REPRESENTATIVE CIVILIAN CONNECTIVITY RUNTIME SAFETY",
      validationErrors: 0,
      dependencyErrors: 0,
      endpointResolutionErrors: 0,
      missingServingCellErrors: 0,
      invalidScoreErrors: 0,
      handoverBeforeTimeToTriggerErrors: 0,
      handoverBeforeDwellErrors: 0,
      pingPongErrors: 0,
      dynamicLoadTotalErrors: 0,
      unknownTowerContributionErrors: 0,
      sourceMutationErrors: 0,
      expectedCountErrors: 0,
      status: "PASSED",
      failed: false,
      errors: []
    };
  }

  function logSafety(safety) {
    var method = safety.status === "PASSED" ? "log" : "error";
    console.group(safety.title);
    console[method]("Validation errors: " + safety.validationErrors);
    console[method]("Dependency errors: " + safety.dependencyErrors);
    console[method]("Endpoint resolution errors: " + safety.endpointResolutionErrors);
    console[method]("Missing serving-cell errors: " + safety.missingServingCellErrors);
    console[method]("Invalid score errors: " + safety.invalidScoreErrors);
    console[method]("Handovers before fulfilled TTT: " + safety.handoverBeforeTimeToTriggerErrors);
    console[method]("Handovers before fulfilled dwell time: " + safety.handoverBeforeDwellErrors);
    console[method]("Ping-pong handovers: " + safety.pingPongErrors);
    console[method]("Dynamic-load total errors: " + safety.dynamicLoadTotalErrors);
    console[method]("Unknown tower contribution errors: " + safety.unknownTowerContributionErrors);
    console[method]("Source mutation errors: " + safety.sourceMutationErrors);
    console[method]("Expected count errors: " + safety.expectedCountErrors);
    console[method]("STATUS: " + safety.status);
    if (safety.errors.length) console.error(safety.errors);
    console.groupEnd();
  }

  function createFailedRuntime(message, validation, plan) {
    var manifest = createManifest(plan || { expectedCounts: {} }, 0);
    manifest.status = "FAILED";
    manifest.lines[manifest.lines.length - 1] = "STATUS: FAILED";
    logManifest(manifest);
    var safety = emptySafety();
    safety.dependencyErrors = 1;
    safety.status = "FAILED";
    safety.failed = true;
    safety.errors.push(message || "Representative civilian connectivity initialization failed.");
    logSafety(safety);
    return {
      validation: validation || null,
      endpointsById: Object.create(null),
      update: function () {},
      getAssociation: function () { return null; },
      getServingTowerId: function () { return null; },
      getAllAssociations: function () { return []; },
      getLastHandover: function () { return null; },
      getHandoverHistory: function () { return []; },
      getDynamicLoadByTowerId: function () { return null; },
      reset: function () { return false; },
      dispose: function () {},
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copy(safety); }
    };
  }

  function create(options) {
    options = options || {};
    var layout = options.layout;
    var trafficPlan = options.trafficPlan;
    var pedestrianPlan = options.pedestrianPlan;
    var associationPlan = options.associationPlan;
    var cellLoadPlan = options.cellLoadPlan;
    var capacityPlan = options.capacityPlan;
    var explorationInterfacePlan = options.explorationInterfacePlan || window.MISSION_BOS_EXPLORATION_INTERFACE_PLAN;
    var plan = options.plan;
    var validator = options.validator;
    var radioModel = options.radioModel || window.MissionBosNetworkRadioModel;
    var trafficRuntime = options.trafficRuntime;
    var pedestrianRuntime = options.pedestrianRuntime;
    var cellLoadRuntime = options.cellLoadRuntime;

    if (!layout || !trafficPlan || !pedestrianPlan || !associationPlan || !cellLoadPlan ||
        !capacityPlan || !explorationInterfacePlan || !plan || !validator || !radioModel ||
        !trafficRuntime || !pedestrianRuntime || !cellLoadRuntime) {
      return createFailedRuntime("One or more representative-connectivity dependencies are missing.", null, plan);
    }
    if (typeof validator.validate !== "function" || typeof validator.logResult !== "function" ||
        typeof radioModel.createDecisionState !== "function" || typeof radioModel.updateDecision !== "function" ||
        typeof cellLoadRuntime.getCellLoad !== "function" ||
        typeof cellLoadRuntime.setDynamicCivilianContributions !== "function") {
      return createFailedRuntime("Representative-connectivity runtime contract is incomplete.", null, plan);
    }

    var validation = validator.validate(
      layout,
      trafficPlan,
      pedestrianPlan,
      associationPlan,
      cellLoadPlan,
      capacityPlan,
      explorationInterfacePlan,
      plan
    );
    validator.logResult(validation);
    if (!validation || validation.status !== "PASSED") {
      return createFailedRuntime("Network exploration validation returned FAILED.", validation, plan);
    }

    var representative = plan.representativeConnectivity || {};
    var sourceId = representative.contributionSourceId;
    var model = associationPlan.selectionModel || {};
    var towerRecords = [];
    var towersById = Object.create(null);
    (associationPlan.towers || []).forEach(function (definition) {
      var source = findById(layout.mobileTowers || [], definition.referenceId);
      if (!source || !source.worldRect) return;
      var tower = {
        id: definition.referenceId,
        available: definition.available === true,
        siteCalibrationOffset: finite(definition.siteCalibrationOffset, 0),
        coverageInfluences: copy(definition.coverageInfluences || []),
        source: source,
        position: {
          x: Number(source.worldRect.x),
          y: finite(source.height, 15),
          z: Number(source.worldRect.z)
        }
      };
      towerRecords.push(tower);
      towersById[tower.id] = tower;
    });

    var endpointsById = Object.create(null);
    var endpointStates = [];
    (representative.endpoints || []).forEach(function (definition) {
      var state = {
        definition: definition,
        endpointId: definition.id,
        referenceId: definition.referenceId,
        kind: definition.kind,
        label: definition.label,
        demandUnits: finite(definition.demandUnits, 0),
        active: definition.active === true,
        position: null,
        previousTowerId: null,
        radioState: radioModel.createDecisionState(),
        handoverHistory: []
      };
      endpointsById[state.endpointId] = state;
      endpointStates.push(state);
    });

    var manifest = createManifest(plan, towerRecords.length);
    logManifest(manifest);
    var safety = emptySafety();
    var failed = manifest.status !== "PASSED";
    if (failed) {
      safety.expectedCountErrors = 1;
      safety.status = "FAILED";
      safety.failed = true;
      safety.errors.push("Representative-connectivity manifest does not match the plan.");
    }

    var currentTime = 0;
    var evaluationAccumulator = 0;
    var safetyAccumulator = 0;
    var handoverHistory = [];
    var lastHandover = null;
    var dynamicContributions = Object.create(null);
    var disposed = false;
    var initialSourceSignature = sourceSignature(
      layout, trafficPlan, pedestrianPlan, associationPlan, cellLoadPlan,
      capacityPlan, explorationInterfacePlan, plan
    );

    function resolvePosition(state) {
      if (state.kind === "civilian-vehicle") {
        var vehicle = trafficRuntime.vehiclesById && trafficRuntime.vehiclesById[state.referenceId];
        var vehiclePosition = vehicle && vehicle.mesh && vehicle.mesh.position;
        if (!vehiclePosition) return null;
        return { x: Number(vehiclePosition.x), y: Number(vehiclePosition.y), z: Number(vehiclePosition.z) };
      }
      var person = pedestrianRuntime.personsById && pedestrianRuntime.personsById[state.referenceId];
      var personPosition = person && person.position;
      if (!personPosition) return null;
      return { x: Number(personPosition.x), y: Number(personPosition.y), z: Number(personPosition.z) };
    }

    function loadSnapshot() {
      var loads = Object.create(null);
      towerRecords.forEach(function (tower) {
        loads[tower.id] = cellLoadRuntime.getCellLoad(tower.id);
      });
      return loads;
    }

    function recordHandover(state, result, priorLastHandoverTime) {
      var event = result.event;
      var runtimeEvent = {
        endpointId: state.endpointId,
        referenceId: state.referenceId,
        label: state.label,
        channel: "CIVILIAN",
        fromTowerId: event.fromTowerId,
        toTowerId: event.toTowerId,
        time: currentTime,
        x: Number(state.position.x),
        z: Number(state.position.z),
        servingScore: event.servingScore,
        candidateScore: event.candidateScore,
        candidateAdvantage: event.candidateAdvantage,
        triggerDurationSeconds: event.triggerDurationSeconds,
        dwellDurationSeconds: currentTime - priorLastHandoverTime,
        reason: event.reason
      };
      state.previousTowerId = event.fromTowerId;
      state.handoverHistory.push(runtimeEvent);
      handoverHistory.push(runtimeEvent);
      lastHandover = runtimeEvent;
      console.log(
        "MISSION BOS CIVILIAN NETWORK HANDOVER CONFIRMED: " + state.label + " · " +
        event.fromTowerId + " -> " + event.toTowerId
      );
    }

    function rebuildContributions() {
      var next = Object.create(null);
      towerRecords.forEach(function (tower) { next[tower.id] = 0; });
      endpointStates.forEach(function (state) {
        var towerId = state.active ? state.radioState.servingTowerId : null;
        if (towerId && Object.prototype.hasOwnProperty.call(next, towerId)) {
          next[towerId] += state.demandUnits;
        }
      });
      dynamicContributions = next;
      if (!cellLoadRuntime.setDynamicCivilianContributions(sourceId, next)) {
        failed = true;
      }
    }

    function evaluateAll(force) {
      var interval = finite(representative.evaluationIntervalSeconds, finite(model.evaluationIntervalSeconds, 0.25));
      if (!force && evaluationAccumulator + EPSILON < interval) return;
      if (force) evaluationAccumulator = 0;
      else evaluationAccumulator %= interval;
      var loads = loadSnapshot();
      endpointStates.forEach(function (state) {
        state.position = resolvePosition(state);
        if (!finitePosition(state.position)) {
          state.active = false;
          state.radioState.status = "FAILED";
          return;
        }
        state.active = state.definition.active === true;
        var priorLastHandoverTime = state.radioState.lastHandoverTime;
        var result = radioModel.updateDecision(state.radioState, {
          time: currentTime,
          position: state.position,
          towers: towerRecords,
          loadsByTowerId: loads,
          model: model
        });
        if (result.event) recordHandover(state, result, priorLastHandoverTime);
      });
      rebuildContributions();
    }

    function associationSnapshot(state) {
      if (!state) return null;
      var towerId = state.active ? state.radioState.servingTowerId : null;
      var cell = towerId && typeof cellLoadRuntime.getCell === "function" ? cellLoadRuntime.getCell(towerId) : null;
      return {
        endpointId: state.endpointId,
        referenceId: state.referenceId,
        label: state.label,
        kind: state.kind,
        channel: "CIVILIAN",
        activityLabel: state.definition.activityLabel,
        demandUnits: state.demandUnits,
        active: state.active,
        servingTowerId: towerId,
        previousTowerId: state.previousTowerId,
        score: state.radioState.servingScore,
        servingScore: state.radioState.servingScore,
        candidateTowerId: state.radioState.candidateTowerId,
        candidateScore: state.radioState.candidateScore,
        candidateAdvantage: state.radioState.candidateAdvantage,
        candidateProgress: state.radioState.candidateProgress,
        lastHandoverTime: state.radioState.lastHandoverTime,
        handoverCount: state.radioState.confirmedHandoverCount,
        status: state.active ? state.radioState.status : "INACTIVE",
        servingCellLoad: cell ? cell.currentLoad : null,
        servingCellStatus: cell ? cell.status : null,
        position: state.position ? copy(state.position) : null
      };
    }

    function runSafetyCheck(initial) {
      var next = emptySafety();
      if (!validation || validation.status !== "PASSED") {
        next.validationErrors += 1;
        next.errors.push("Network exploration validation no longer reports PASSED.");
      }
      var trafficSafety = trafficRuntime.getSafetyStatus && trafficRuntime.getSafetyStatus();
      var pedestrianSafety = pedestrianRuntime.getSafetyStatus && pedestrianRuntime.getSafetyStatus();
      var loadSafety = cellLoadRuntime.getSafetyStatus && cellLoadRuntime.getSafetyStatus();
      if (!trafficSafety || trafficSafety.status !== "PASSED" ||
          !pedestrianSafety || pedestrianSafety.status !== "PASSED" ||
          !loadSafety || loadSafety.status !== "PASSED") {
        next.dependencyErrors += 1;
        next.errors.push("Traffic, pedestrian or Cell Load runtime is not safe.");
      }
      if (sourceSignature(layout, trafficPlan, pedestrianPlan, associationPlan, cellLoadPlan,
          capacityPlan, explorationInterfacePlan, plan) !== initialSourceSignature) {
        next.sourceMutationErrors += 1;
        next.errors.push("A frozen Network Exploration source changed during runtime.");
      }
      if (endpointStates.length !== Number((plan.expectedCounts || {}).representativeEndpoints || 0)) {
        next.expectedCountErrors += 1;
        next.errors.push("Unexpected representative endpoint count.");
      }
      endpointStates.forEach(function (state) {
        if (!finitePosition(state.position)) {
          next.endpointResolutionErrors += 1;
          next.errors.push("Endpoint position unavailable: " + state.endpointId);
          return;
        }
        if (!state.radioState.servingTowerId || !towersById[state.radioState.servingTowerId]) {
          next.missingServingCellErrors += 1;
          next.errors.push("Serving tower unavailable: " + state.endpointId);
        }
        if (!isFinite(Number(state.radioState.servingScore))) {
          next.invalidScoreErrors += 1;
          next.errors.push("Invalid serving score: " + state.endpointId);
        }
        for (var i = 0; i < state.handoverHistory.length; i += 1) {
          var event = state.handoverHistory[i];
          if (Number(event.triggerDurationSeconds) + EPSILON < finite(model.timeToTriggerSeconds, 0.75)) {
            next.handoverBeforeTimeToTriggerErrors += 1;
            next.errors.push("TTT violated: " + state.endpointId);
          }
          if (Number(event.dwellDurationSeconds) + EPSILON < finite(model.minimumDwellSeconds, 3)) {
            next.handoverBeforeDwellErrors += 1;
            next.errors.push("Dwell time violated: " + state.endpointId);
          }
          if (i > 0) {
            var previous = state.handoverHistory[i - 1];
            var dt = Number(event.time) - Number(previous.time);
            if (event.toTowerId === previous.fromTowerId && dt + EPSILON < finite(model.minimumDwellSeconds, 3)) {
              next.pingPongErrors += 1;
              next.errors.push("Ping-pong handover: " + state.endpointId);
            }
          }
        }
      });
      var total = 0;
      Object.keys(dynamicContributions).forEach(function (towerId) {
        if (!towersById[towerId]) {
          next.unknownTowerContributionErrors += 1;
          next.errors.push("Unknown contribution tower: " + towerId);
        }
        total += finite(dynamicContributions[towerId], 0);
      });
      if (Math.abs(total - finite(representative.totalDynamicDemandUnits, 6)) > EPSILON) {
        next.dynamicLoadTotalErrors += 1;
        next.errors.push("Representative dynamic load does not total six units.");
      }
      if (next.errors.length || failed) {
        next.status = "FAILED";
        next.failed = true;
        failed = true;
      }
      safety = next;
      if (initial || safety.failed) logSafety(safety);
    }

    function update(delta) {
      if (disposed || failed) return;
      var step = Math.max(0, Math.min(finite(delta, 0), finite(representative.maximumDeltaSeconds, 0.25)));
      currentTime += step;
      evaluationAccumulator += step;
      safetyAccumulator += step;
      evaluateAll(false);
      if (safetyAccumulator + EPSILON >= SAFETY_INTERVAL_SECONDS) {
        safetyAccumulator %= SAFETY_INTERVAL_SECONDS;
        runSafetyCheck(false);
      }
    }

    function reset() {
      if (disposed || failed) return false;
      currentTime = 0;
      evaluationAccumulator = 0;
      safetyAccumulator = 0;
      handoverHistory.length = 0;
      lastHandover = null;
      endpointStates.forEach(function (state) {
        state.position = null;
        state.previousTowerId = null;
        state.handoverHistory.length = 0;
        state.radioState = radioModel.createDecisionState();
        state.active = state.definition.active === true;
      });
      cellLoadRuntime.setDynamicCivilianContributions(sourceId, {});
      dynamicContributions = Object.create(null);
      evaluateAll(true);
      runSafetyCheck(false);
      return !failed;
    }

    function dispose() {
      if (disposed) return;
      cellLoadRuntime.setDynamicCivilianContributions(sourceId, {});
      disposed = true;
      endpointStates.length = 0;
      handoverHistory.length = 0;
      dynamicContributions = Object.create(null);
    }

    evaluateAll(true);
    runSafetyCheck(true);

    return {
      validation: validation,
      endpointsById: endpointsById,
      update: update,
      getAssociation: function (endpointId) { return associationSnapshot(endpointsById[endpointId]); },
      getServingTowerId: function (endpointId) {
        var state = endpointsById[endpointId];
        return state && state.active ? state.radioState.servingTowerId : null;
      },
      getAllAssociations: function () { return endpointStates.map(associationSnapshot); },
      getLastHandover: function () { return lastHandover ? copy(lastHandover) : null; },
      getHandoverHistory: function () { return handoverHistory.map(copy); },
      getDynamicLoadByTowerId: function (towerId) {
        if (typeof towerId === "string") return finite(dynamicContributions[towerId], 0);
        return copy(dynamicContributions);
      },
      reset: reset,
      dispose: dispose,
      getManifest: function () { return copy(manifest); },
      getSafetyStatus: function () { return copy(safety); }
    };
  }

  window.MissionBosCivilianConnectivityController = { create: create };
})();
