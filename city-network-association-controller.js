/* Mission BOS - Build 009N.5
   Realistic Network Association V3 - deterministic stateful runtime controller.

   Uses MissionBosNetworkRadioModel as the single mathematical source for radio
   scores and handover decisions. No modules. No fetch. No runtime randomness.
*/
(function () {
  "use strict";

  var SAFETY_INTERVAL_SECONDS = 0.25;
  var EPSILON = 1e-9;

  function finite(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
  }

  function findById(items, id) {
    for (var i = 0; i < (items || []).length; i += 1) {
      var item = items[i];
      if (item && (item.id === id || item.referenceId === id || item.towerId === id)) return item;
    }
    return null;
  }

  function copyObject(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function isFinitePosition(position) {
    return !!position && isFinite(Number(position.x)) && isFinite(Number(position.z));
  }

  function normalizeMissionState(runtimeState) {
    if (typeof runtimeState === "string") return runtimeState;
    if (runtimeState && typeof runtimeState.missionState === "string") return runtimeState.missionState;
    return "READY";
  }

  function countFixedServingTowerDefinitions(communicationPlan) {
    if (!communicationPlan) return 0;
    var count = 0;
    if (communicationPlan.communicationStory && communicationPlan.communicationStory.servingTowerId) count += 1;
    (communicationPlan.endpoints || []).forEach(function (endpoint) {
      if (endpoint && endpoint.kind === "tower") count += 1;
    });
    (communicationPlan.bosLinks || []).concat(communicationPlan.civilianLinks || []).forEach(function (link) {
      if (!link) return;
      if (link.fixedTowerId || link.servingTowerId) count += 1;
      if (/COMM_TOWER_/i.test(String(link.from || "")) || /COMM_TOWER_/i.test(String(link.to || ""))) count += 1;
    });
    return count;
  }

  function createManifest(actual, expected, fixedDefinitions) {
    expected = expected || {};
    var passed =
      actual.towers === Number(expected.towers || 0) &&
      actual.mobileEndpoints === Number(expected.mobileEndpoints || 0) &&
      actual.responseVehicleEndpoints === Number(expected.responseVehicleEndpoints || 0) &&
      actual.missionPhoneEndpoints === Number(expected.missionPhoneEndpoints || 0) &&
      fixedDefinitions === Number(expected.fixedServingTowerDefinitions || 0);
    return {
      title: "MISSION BOS NETWORK ASSOCIATION RENDER/RUNTIME MANIFEST",
      actual: {
        towers: actual.towers,
        mobileEndpoints: actual.mobileEndpoints,
        responseVehicleEndpoints: actual.responseVehicleEndpoints,
        missionPhoneEndpoints: actual.missionPhoneEndpoints,
        fixedServingTowerDefinitions: fixedDefinitions
      },
      expected: {
        towers: Number(expected.towers || 0),
        mobileEndpoints: Number(expected.mobileEndpoints || 0),
        responseVehicleEndpoints: Number(expected.responseVehicleEndpoints || 0),
        missionPhoneEndpoints: Number(expected.missionPhoneEndpoints || 0),
        fixedServingTowerDefinitions: Number(expected.fixedServingTowerDefinitions || 0)
      },
      status: passed ? "PASSED" : "FAILED"
    };
  }

  function logManifest(manifest) {
    var method = manifest.status === "PASSED" ? "log" : "error";
    console.group(manifest.title);
    console[method]("Towers: " + manifest.actual.towers + " / " + manifest.expected.towers);
    console[method]("Mobile endpoints: " + manifest.actual.mobileEndpoints + " / " + manifest.expected.mobileEndpoints);
    console[method]("Response endpoints: " + manifest.actual.responseVehicleEndpoints + " / " + manifest.expected.responseVehicleEndpoints);
    console[method]("Mission-phone endpoints: " + manifest.actual.missionPhoneEndpoints + " / " + manifest.expected.missionPhoneEndpoints);
    console[method]("Fixed serving-tower definitions: " + manifest.actual.fixedServingTowerDefinitions + " / " + manifest.expected.fixedServingTowerDefinitions);
    console[method]("STATUS: " + manifest.status);
    console.groupEnd();
  }

  function createSafety() {
    return {
      title: "MISSION BOS NETWORK ASSOCIATION V3 RUNTIME SAFETY",
      invalidScoreErrors: 0,
      missingServingCellErrors: 0,
      handoverBeforeTimeToTriggerErrors: 0,
      handoverBeforeDwellErrors: 0,
      pingPongErrors: 0,
      fixedServingTowerErrors: 0,
      candidateStateLeakErrors: 0,
      sourceMutationErrors: 0,
      endpointResolutionErrors: 0,
      expectedCountErrors: 0,
      dependencyErrors: 0,
      status: "PASSED",
      failed: false,
      errors: []
    };
  }

  function copySafety(safety) {
    return copyObject(safety);
  }

  function logSafety(safety) {
    var method = safety.status === "PASSED" ? "log" : "error";
    console.group(safety.title);
    console[method]("Invalid scores: " + safety.invalidScoreErrors);
    console[method]("Missing serving cell for active endpoint: " + safety.missingServingCellErrors);
    console[method]("Handovers before fulfilled TTT: " + safety.handoverBeforeTimeToTriggerErrors);
    console[method]("Handovers before fulfilled dwell time: " + safety.handoverBeforeDwellErrors);
    console[method]("Ping-pong handovers: " + safety.pingPongErrors);
    console[method]("Fixed serving-tower definitions: " + safety.fixedServingTowerErrors);
    console[method]("Candidate-state leaks after reset: " + safety.candidateStateLeakErrors);
    console[method]("Source mutations: " + safety.sourceMutationErrors);
    console[method]("Endpoint resolution errors: " + safety.endpointResolutionErrors);
    console[method]("Expected count errors: " + safety.expectedCountErrors);
    console[method]("Dependency errors: " + safety.dependencyErrors);
    console[method]("STATUS: " + safety.status);
    if (safety.errors.length) console.error(safety.errors);
    console.groupEnd();
  }

  function createFailedRuntime(message, validation, plan) {
    var expected = plan && plan.expectedCounts ? plan.expectedCounts : {};
    var manifest = createManifest({
      towers: 0,
      mobileEndpoints: 0,
      responseVehicleEndpoints: 0,
      missionPhoneEndpoints: 0
    }, expected, 1);
    manifest.status = "FAILED";
    logManifest(manifest);
    var safety = createSafety();
    safety.dependencyErrors = 1;
    safety.status = "FAILED";
    safety.failed = true;
    safety.errors.push(message || "Network association initialization failed.");
    logSafety(safety);
    return {
      validation: validation || null,
      towersById: Object.create(null),
      endpointsById: Object.create(null),
      update: function () {},
      getAssociation: function () { return null; },
      getServingTowerId: function () { return null; },
      getServingTower: function () { return null; },
      getAllAssociations: function () { return []; },
      getCandidateState: function () { return null; },
      getAllCandidateStates: function () { return []; },
      getLastHandover: function () { return null; },
      getHandoverHistory: function () { return []; },
      reset: function () { return false; },
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copySafety(safety); },
      dispose: function () {}
    };
  }

  function createSourceSignature(layout, responsePlan, incidentPlan, scenePlan, plan, cellLoadPlan) {
    return JSON.stringify({
      towers: (layout.mobileTowers || []).map(function (tower) {
        return { id: tower.id, worldRect: tower.worldRect, height: tower.height };
      }),
      responseVehicles: ((incidentPlan && incidentPlan.vehicles) || (responsePlan && responsePlan.vehicles) || []).map(function (vehicle) {
        return {
          id: vehicle.id,
          routeId: vehicle.routeId,
          outboundSpeed: vehicle.outboundSpeed,
          returnSpeed: vehicle.returnSpeed,
          footprintLength: vehicle.footprintLength,
          footprintWidth: vehicle.footprintWidth
        };
      }),
      phones: (scenePlan.actors || []).filter(function (actor) {
        return actor.role === "spectator" && actor.phone === true;
      }).map(function (actor) {
        return { id: actor.id, role: actor.role, phone: actor.phone, position: actor.position };
      }),
      associationPlan: plan,
      cellLoadPlan: cellLoadPlan
    });
  }

  function create(options) {
    options = options || {};
    var layout = options.layout;
    var plan = options.plan;
    var validator = options.validator;
    var radioModel = options.radioModel || window.MissionBosNetworkRadioModel;
    var responseRuntime = options.responseRuntime;
    var responsePlan = options.responsePlan || window.MISSION_BOS_RESPONSE_VEHICLE_PLAN;
    var incidentPlan = options.incidentPlan || window.MISSION_BOS_INCIDENT_RESPONSE_PLAN;
    var scenePlan = options.scenePlan || window.MISSION_BOS_MISSION_001_SCENE_PLAN;
    var communicationPlan = options.communicationPlan || window.MISSION_BOS_TELEKOM_COMMUNICATION_PLAN;
    var cellLoadRuntime = options.cellLoadRuntime;
    var cellLoadPlan = options.cellLoadPlan || window.MISSION_BOS_CELL_LOAD_PLAN;

    if (!layout || !plan || !responsePlan || !incidentPlan || !scenePlan || !cellLoadPlan) {
      return createFailedRuntime("One or more frozen association sources are missing.", null, plan);
    }
    if (!radioModel || typeof radioModel.createDecisionState !== "function" ||
        typeof radioModel.updateDecision !== "function" || typeof radioModel.rankTowers !== "function") {
      return createFailedRuntime("MissionBosNetworkRadioModel is unavailable.", null, plan);
    }
    if (!responseRuntime || !responseRuntime.vehiclesById) {
      return createFailedRuntime("The validated response-vehicle runtime is required.", null, plan);
    }
    if (!cellLoadRuntime || typeof cellLoadRuntime.getCellLoad !== "function" ||
        typeof cellLoadRuntime.getCell !== "function" || typeof cellLoadRuntime.getSafetyStatus !== "function") {
      return createFailedRuntime("The validated local cell-load runtime is required.", null, plan);
    }
    var initialCellSafety = cellLoadRuntime.getSafetyStatus();
    if (!initialCellSafety || initialCellSafety.status !== "PASSED") {
      return createFailedRuntime("The local cell-load runtime is not safe.", null, plan);
    }
    if (!validator || typeof validator.validate !== "function" || typeof validator.logResult !== "function") {
      return createFailedRuntime("MissionBosNetworkAssociationValidator is incomplete.", null, plan);
    }

    var validation = validator.validate(layout, responsePlan, incidentPlan, scenePlan, plan, cellLoadPlan);
    validator.logResult(validation);
    if (!validation || validation.status !== "PASSED") {
      return createFailedRuntime("Realistic network association validation returned FAILED.", validation, plan);
    }

    var towersById = Object.create(null);
    var towerRecords = [];
    (plan.towers || []).forEach(function (definition) {
      var source = findById(layout.mobileTowers || [], definition.referenceId);
      if (!source || !source.worldRect) return;
      var record = {
        id: definition.referenceId,
        cellId: definition.id,
        label: definition.label,
        available: definition.available === true,
        siteCalibrationOffset: finite(definition.siteCalibrationOffset, 0),
        coverageInfluences: copyObject(definition.coverageInfluences || []),
        source: source,
        position: {
          x: Number(source.worldRect.x),
          y: finite(source.height, 0) + 0.35,
          z: Number(source.worldRect.z)
        }
      };
      towersById[record.id] = record;
      towerRecords.push(record);
    });

    var actorsById = Object.create(null);
    (scenePlan.actors || []).forEach(function (actor) { actorsById[actor.id] = actor; });

    var endpointsById = Object.create(null);
    var endpointStates = [];
    (plan.mobileEndpoints || []).forEach(function (definition) {
      var state = {
        definition: definition,
        endpointId: definition.id,
        referenceId: definition.referenceId,
        channel: definition.channel,
        active: false,
        position: null,
        radioState: radioModel.createDecisionState(),
        previousTowerId: null,
        handoverHistory: [],
        lastEvaluationTime: 0
      };
      endpointsById[state.endpointId] = state;
      endpointStates.push(state);
    });

    var model = plan.selectionModel || {};
    var evaluationInterval = finite(model.evaluationIntervalSeconds, 0.25);
    var timeToTrigger = finite(model.timeToTriggerSeconds, 0.75);
    var minimumDwell = finite(model.minimumDwellSeconds, 3.0);
    var currentTime = 0;
    var evaluationAccumulator = 0;
    var safetyAccumulator = 0;
    var missionState = "READY";
    var previousMissionState = "READY";
    var disposed = false;
    var failed = false;
    var handoverHistory = [];
    var lastHandover = null;
    var sourceSignature = createSourceSignature(layout, responsePlan, incidentPlan, scenePlan, plan, cellLoadPlan);
    var fixedServingTowerDefinitions = countFixedServingTowerDefinitions(communicationPlan);

    var actualCounts = {
      towers: towerRecords.length,
      mobileEndpoints: endpointStates.length,
      responseVehicleEndpoints: endpointStates.filter(function (state) { return state.definition.kind === "response-vehicle"; }).length,
      missionPhoneEndpoints: endpointStates.filter(function (state) { return state.definition.kind === "mission-phone"; }).length
    };
    var manifest = createManifest(actualCounts, plan.expectedCounts || {}, fixedServingTowerDefinitions);
    logManifest(manifest);

    var safety = createSafety();
    if (manifest.status !== "PASSED") {
      safety.expectedCountErrors = 1;
      safety.errors.push("Association manifest does not match expected counts.");
    }
    if (fixedServingTowerDefinitions !== 0) {
      safety.fixedServingTowerErrors = fixedServingTowerDefinitions;
      safety.errors.push("A fixed serving-tower definition remains in the communication configuration.");
    }
    if (safety.errors.length) {
      safety.status = "FAILED";
      safety.failed = true;
      failed = true;
    }

    function endpointIsActive(definition, stateId) {
      if (definition.kind === "response-vehicle") return definition.active !== false;
      return Array.isArray(definition.activeStates) && definition.activeStates.indexOf(stateId) >= 0;
    }

    function resolvePosition(state) {
      if (state.definition.kind === "response-vehicle") {
        var vehicleState = responseRuntime.vehiclesById[state.referenceId];
        if (!vehicleState || !vehicleState.mesh || !vehicleState.mesh.position) return null;
        return {
          x: Number(vehicleState.mesh.position.x),
          y: Number(vehicleState.mesh.position.y),
          z: Number(vehicleState.mesh.position.z)
        };
      }
      var actor = actorsById[state.referenceId];
      if (!actor || !actor.position) return null;
      return {
        x: Number(actor.position.x),
        y: Number(actor.position.y || 0) + 1.48,
        z: Number(actor.position.z)
      };
    }

    function loadsByTowerId() {
      var loads = Object.create(null);
      towerRecords.forEach(function (tower) {
        loads[tower.id] = cellLoadRuntime.getCellLoad(tower.id);
      });
      return loads;
    }

    function clearEndpointForInactive(state) {
      state.active = false;
      state.position = resolvePosition(state);
      state.previousTowerId = state.radioState.servingTowerId;
      state.radioState = radioModel.createDecisionState();
    }

    function recordConfirmedHandover(state, result, priorLastHandoverTime) {
      var event = result.event;
      var runtimeEvent = {
        endpointId: state.endpointId,
        referenceId: state.referenceId,
        label: state.definition.label,
        channel: state.channel,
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
        "MISSION BOS NETWORK HANDOVER CONFIRMED: " + state.definition.label + " · " +
        event.fromTowerId + " -> " + event.toTowerId +
        " · TTT " + Number(event.triggerDurationSeconds).toFixed(2) + " s"
      );
    }

    function evaluateState(state, loads) {
      var active = endpointIsActive(state.definition, missionState);
      if (!active) {
        clearEndpointForInactive(state);
        return;
      }

      state.active = true;
      state.position = resolvePosition(state);
      state.lastEvaluationTime = currentTime;
      if (!isFinitePosition(state.position)) {
        state.radioState.status = "FAILED";
        return;
      }

      var priorLastHandoverTime = state.radioState.lastHandoverTime;
      var result = radioModel.updateDecision(state.radioState, {
        time: currentTime,
        position: state.position,
        towers: towerRecords,
        loadsByTowerId: loads,
        model: model
      });
      if (result.event) recordConfirmedHandover(state, result, priorLastHandoverTime);
    }

    function clearCycleHistory() {
      handoverHistory.length = 0;
      lastHandover = null;
      endpointStates.forEach(function (state) {
        state.handoverHistory.length = 0;
        state.previousTowerId = null;
        state.radioState.confirmedHandoverCount = 0;
        state.radioState.candidateTowerId = null;
        state.radioState.candidateScore = null;
        state.radioState.candidateAdvantage = null;
        state.radioState.candidateSince = null;
        state.radioState.candidateProgress = 0;
        if (state.radioState.servingTowerId) state.radioState.status = "ATTACHED";
      });
    }

    function evaluateAll(force) {
      if (failed || disposed) return;
      if (!force && evaluationAccumulator + EPSILON < evaluationInterval) return;
      if (force) evaluationAccumulator = 0;
      else evaluationAccumulator %= evaluationInterval;
      var loads = loadsByTowerId();
      endpointStates.forEach(function (state) { evaluateState(state, loads); });
    }

    function addSafetyError(next, key, message) {
      next[key] += 1;
      next.errors.push(message);
    }

    function runSafetyCheck(initial) {
      var next = createSafety();
      if (createSourceSignature(layout, responsePlan, incidentPlan, scenePlan, plan, cellLoadPlan) !== sourceSignature) {
        addSafetyError(next, "sourceMutationErrors", "A frozen association source changed during runtime.");
      }
      var cellSafety = cellLoadRuntime.getSafetyStatus();
      if (!cellSafety || cellSafety.status !== "PASSED") {
        addSafetyError(next, "dependencyErrors", "Local cell-load runtime is not safe.");
      }
      if (countFixedServingTowerDefinitions(communicationPlan) !== 0) {
        addSafetyError(next, "fixedServingTowerErrors", "A fixed serving-tower definition is present.");
      }
      if (endpointStates.length !== Number((plan.expectedCounts || {}).mobileEndpoints || 0) ||
          towerRecords.length !== Number((plan.expectedCounts || {}).towers || 0)) {
        addSafetyError(next, "expectedCountErrors", "Runtime endpoint or tower counts changed.");
      }

      endpointStates.forEach(function (state) {
        var rs = state.radioState;
        if (!state.active) {
          if (rs.candidateTowerId || rs.candidateSince !== null || rs.candidateProgress > EPSILON) {
            addSafetyError(next, "candidateStateLeakErrors", "Inactive endpoint retained a candidate: " + state.endpointId);
          }
          return;
        }
        if (!isFinitePosition(state.position)) {
          addSafetyError(next, "endpointResolutionErrors", "Endpoint position unavailable: " + state.endpointId);
          return;
        }
        if (!rs.servingTowerId || !towersById[rs.servingTowerId] || towersById[rs.servingTowerId].available !== true) {
          addSafetyError(next, "missingServingCellErrors", "Serving cell unavailable: " + state.endpointId);
        }
        if (!isFinite(Number(rs.servingScore))) {
          addSafetyError(next, "invalidScoreErrors", "Serving score is invalid: " + state.endpointId);
        }
        if (rs.candidateTowerId) {
          if (!towersById[rs.candidateTowerId] || !isFinite(Number(rs.candidateScore)) ||
              !isFinite(Number(rs.candidateAdvantage)) || !isFinite(Number(rs.candidateProgress))) {
            addSafetyError(next, "invalidScoreErrors", "Candidate state is invalid: " + state.endpointId);
          }
          if (rs.candidateProgress < -EPSILON || rs.candidateProgress > 1 + EPSILON) {
            addSafetyError(next, "invalidScoreErrors", "Candidate progress is outside 0..1: " + state.endpointId);
          }
        }

        for (var i = 0; i < state.handoverHistory.length; i += 1) {
          var event = state.handoverHistory[i];
          if (Number(event.triggerDurationSeconds) + EPSILON < timeToTrigger) {
            addSafetyError(next, "handoverBeforeTimeToTriggerErrors", "TTT violated: " + state.endpointId);
          }
          if (Number(event.dwellDurationSeconds) + EPSILON < minimumDwell) {
            addSafetyError(next, "handoverBeforeDwellErrors", "Dwell time violated: " + state.endpointId);
          }
          if (!isFinite(Number(event.servingScore)) || !isFinite(Number(event.candidateScore)) ||
              !isFinite(Number(event.candidateAdvantage))) {
            addSafetyError(next, "invalidScoreErrors", "Confirmed handover score is invalid: " + state.endpointId);
          }
          if (i > 0) {
            var previous = state.handoverHistory[i - 1];
            var dt = Number(event.time) - Number(previous.time);
            var dx = Number(event.x) - Number(previous.x);
            var dz = Number(event.z) - Number(previous.z);
            var distance = Math.sqrt(dx * dx + dz * dz);
            if (event.toTowerId === previous.fromTowerId &&
                (dt + EPSILON < minimumDwell || distance < 1.0)) {
              addSafetyError(next, "pingPongErrors", "Immediate return to previous cell: " + state.endpointId);
            }
          }
        }

        if (missionState === "READY" && rs.candidateTowerId) {
          addSafetyError(next, "candidateStateLeakErrors", "Candidate state remained after mission reset: " + state.endpointId);
        }
      });

      if (next.errors.length) {
        next.status = "FAILED";
        next.failed = true;
        failed = true;
        endpointStates.forEach(function (state) { state.radioState.status = "FAILED"; });
      }
      safety = next;
      if (initial || safety.failed) logSafety(safety);
    }

    function update(delta, elapsed, runtimeState) {
      if (disposed || failed) return;
      var clampedDelta = Math.max(0, Math.min(finite(delta, 0), 0.25));
      currentTime += clampedDelta;
      evaluationAccumulator += clampedDelta;
      safetyAccumulator += clampedDelta;
      var nextMissionState = normalizeMissionState(runtimeState);
      var stateChanged = nextMissionState !== missionState;
      previousMissionState = missionState;
      missionState = nextMissionState;
      if (stateChanged && missionState === "READY" && previousMissionState !== "READY") clearCycleHistory();
      evaluateAll(stateChanged);
      if (!stateChanged) evaluateAll(false);
      if (safetyAccumulator + EPSILON >= SAFETY_INTERVAL_SECONDS) {
        safetyAccumulator %= SAFETY_INTERVAL_SECONDS;
        runSafetyCheck(false);
      }
    }

    function associationSnapshot(state) {
      if (!state) return null;
      var rs = state.radioState;
      var cell = rs.servingTowerId ? cellLoadRuntime.getCell(rs.servingTowerId) : null;
      return {
        endpointId: state.endpointId,
        referenceId: state.referenceId,
        label: state.definition.label,
        channel: state.channel,
        active: state.active,
        servingTowerId: rs.servingTowerId,
        previousTowerId: state.previousTowerId,
        score: rs.servingScore,
        servingScore: rs.servingScore,
        candidateTowerId: rs.candidateTowerId,
        candidateScore: rs.candidateScore,
        candidateAdvantage: rs.candidateAdvantage,
        candidateProgress: rs.candidateProgress,
        candidateSince: rs.candidateSince,
        lastHandoverTime: rs.lastHandoverTime,
        handoverCount: rs.confirmedHandoverCount,
        status: state.active ? rs.status : "INACTIVE",
        servingCellLoad: cell ? cell.currentLoad : null,
        servingCellStatus: cell ? cell.status : null,
        servingCellBosPriority: cell ? cell.bosPriorityActive === true : false,
        position: state.position ? { x: state.position.x, y: state.position.y, z: state.position.z } : null
      };
    }

    function candidateSnapshot(state) {
      if (!state) return null;
      var rs = state.radioState;
      return {
        endpointId: state.endpointId,
        servingTowerId: rs.servingTowerId,
        candidateTowerId: rs.candidateTowerId,
        candidateAdvantage: rs.candidateAdvantage,
        candidateProgress: rs.candidateProgress,
        status: state.active && rs.candidateTowerId ? "HANDOVER_CANDIDATE" : (state.active ? "ATTACHED" : "INACTIVE")
      };
    }

    function reset() {
      if (disposed || failed) return false;
      currentTime = 0;
      evaluationAccumulator = 0;
      safetyAccumulator = 0;
      missionState = "READY";
      previousMissionState = "READY";
      handoverHistory.length = 0;
      lastHandover = null;
      endpointStates.forEach(function (state) {
        state.active = false;
        state.position = null;
        state.previousTowerId = null;
        state.handoverHistory.length = 0;
        state.lastEvaluationTime = 0;
        state.radioState = radioModel.createDecisionState();
      });
      evaluateAll(true);
      runSafetyCheck(false);
      return !failed;
    }

    function dispose() {
      disposed = true;
      endpointStates.length = 0;
      handoverHistory.length = 0;
    }

    evaluateAll(true);
    runSafetyCheck(true);

    return {
      validation: validation,
      towersById: towersById,
      endpointsById: endpointsById,
      update: update,
      getAssociation: function (endpointId) { return associationSnapshot(endpointsById[endpointId]); },
      getServingTowerId: function (endpointId) {
        var state = endpointsById[endpointId];
        return state && state.active ? state.radioState.servingTowerId : null;
      },
      getServingTower: function (endpointId) {
        var state = endpointsById[endpointId];
        var id = state && state.active ? state.radioState.servingTowerId : null;
        var tower = id ? towersById[id] : null;
        return tower ? {
          id: tower.id,
          cellId: tower.cellId,
          label: tower.label,
          available: tower.available,
          position: { x: tower.position.x, y: tower.position.y, z: tower.position.z },
          source: tower.source
        } : null;
      },
      getAllAssociations: function () { return endpointStates.map(associationSnapshot); },
      getCandidateState: function (endpointId) { return candidateSnapshot(endpointsById[endpointId]); },
      getAllCandidateStates: function () { return endpointStates.map(candidateSnapshot); },
      getLastHandover: function () { return lastHandover ? copyObject(lastHandover) : null; },
      getHandoverHistory: function () { return handoverHistory.map(copyObject); },
      reset: reset,
      getManifest: function () { return manifest; },
      getSafetyStatus: function () { return copySafety(safety); },
      dispose: dispose
    };
  }

  window.MissionBosNetworkAssociationController = { create: create };
})();
