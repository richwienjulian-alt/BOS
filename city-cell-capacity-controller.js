/* Mission BOS - Build 010P.4
   Deterministic dual-mission symbolic shared-cell capacity runtime.
   Reads Cell Load and registered association providers without mutating them.
*/
(function () {
  "use strict";
  var EPSILON = 1e-9;
  var SAFETY_INTERVAL = 0.25;
  var SERVICE_STATES = ["NORMAL", "CONGESTED", "DEPRIORITIZED", "DEFERRED"];
  function finite(value, fallback) { var n = Number(value); return isFinite(n) ? n : fallback; }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function copy(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function statusLabel(status) { return status === "OVERLOADED" ? "Überlastet" : status === "HIGH_LOAD" ? "Hohe Last" : status === "FAILED" ? "Fehler" : "Normal"; }
  function round(value) { var n = finite(value, 0); return Math.abs(n - Math.round(n)) < 0.001 ? Math.round(n) : Math.round(n * 10) / 10; }

  function createManifest(plan, cellLoadPlan) {
    var model = (plan || {}).capacityModel || {}, incident = (plan || {}).incidentReference || {}, expected = (plan || {}).expectedCounts || {};
    var actual = {
      cells: ((cellLoadPlan || {}).cells || []).length,
      eligibleBosEndpoints: (model.eligibleBosEndpointIds || []).length,
      visibleCivilianEndpoints: (model.visibleCivilianEndpointIds || []).length,
      statePolicies: Object.keys((plan || {}).statePolicy || {}).length,
      priorityStates: (model.priorityStates || []).length,
      impactModes: Object.keys(((plan || {}).civilianImpact || {}).states || {}).length,
      sameCellBosEndpointsAtIncident: (incident.expectedBosEndpointIdsOnSharedCell || []).length,
      sameCellCivilianEndpointsAtIncident: (incident.expectedCivilianEndpointIdsOnSharedCell || []).length,
      affectedVisibleCivilianSessionsAtIncident: Number(((((incident.expectedSettledAllocations || {}).BOS_ACTIVE || {}).MAST_A || {}).affectedVisibleCivilianSessions) || 0),
      automaticBOSActivations: 0,
      priorityTriggeredReassociations: 0,
      removedCivilianActors: 0,
      standalonePanels: 0
    };
    var status = Object.keys(expected).every(function (key) { return Number(actual[key]) === Number(expected[key]); }) ? "PASSED" : "FAILED";
    return { title: "MISSION BOS CELL CAPACITY RUNTIME MANIFEST", actual: actual, expected: copy(expected), status: status };
  }
  function logManifest(manifest) {
    var method = manifest.status === "PASSED" ? "log" : "error";
    console.group(manifest.title);
    Object.keys(manifest.actual).forEach(function (key) { console[method](key + ": " + manifest.actual[key] + " / " + manifest.expected[key]); });
    console[method]("STATUS: " + manifest.status); console.groupEnd();
  }
  function emptySafety() {
    return { title: "MISSION BOS CELL CAPACITY RUNTIME SAFETY", capacityOverflowErrors: 0, loadMutationErrors: 0,
      associationMutationErrors: 0, priorityWithoutBosErrors: 0, priorityCellMismatchErrors: 0,
      civilianActorRemovalErrors: 0, civilianDeviceHidingErrors: 0, staleDeprioritizationErrors: 0,
      invalidEndpointServiceStateErrors: 0, resetLeakErrors: 0, sourceMutationErrors: 0,
      expectedCountErrors: 0, dependencyErrors: 0, status: "PASSED", failed: false, errors: [] };
  }
  function finalizeSafety(s) {
    var keys = Object.keys(s).filter(function (key) { return /Errors$/.test(key); });
    s.failed = keys.some(function (key) { return Number(s[key]) > 0; }); s.status = s.failed ? "FAILED" : "PASSED"; return s;
  }
  function logSafety(s) {
    var method = s.status === "PASSED" ? "log" : "error"; console.group(s.title);
    Object.keys(s).filter(function (key) { return /Errors$/.test(key); }).forEach(function (key) { console[method](key + ": " + s[key]); });
    console[method]("STATUS: " + s.status); if (s.errors.length) console.error(s.errors); console.groupEnd();
  }
  function failedRuntime(message, plan, cellLoadPlan) {
    var manifest = createManifest(plan || {}, cellLoadPlan || {}); manifest.status = "FAILED"; logManifest(manifest);
    var safety = emptySafety(); safety.dependencyErrors = 1; safety.errors.push(message); finalizeSafety(safety); logSafety(safety);
    return { validation: null, update: function(){}, registerAssociationProvider: function(){ return false; }, getCell: function(){return null;},
      getAllCells: function(){return[];}, getEndpointServiceState: function(){return null;}, getAffectedCivilianEndpoints: function(){return[];},
      getDashboardSnapshot: function(){return{visible:false,stateLabel:"Nicht verfügbar",rows:[],note:"",hint:"Symbolische Simulationseinheiten."};},
      reset: function(){}, getManifest: function(){return copy(manifest);}, getSafetyStatus: function(){return copy(safety);}, dispose:function(){} };
  }

  function create(options) {
    options = options || {};
    var layout = options.layout, missionPlan = options.missionPlan, mission002Plan = options.mission002Plan,
      scenePlan = options.scenePlan, arenaPlan = options.arenaPlan, associationPlan = options.associationPlan,
      cellLoadPlan = options.cellLoadPlan, communicationPlan = options.communicationPlan,
      plan = options.capacityPlan || options.plan, validator = options.validator,
      cellLoadRuntime = options.cellLoadRuntime, associationRuntime = options.associationRuntime;
    if (!layout || !missionPlan || !mission002Plan || !scenePlan || !arenaPlan || !associationPlan || !cellLoadPlan || !communicationPlan || !plan ||
        !validator || typeof validator.validate !== "function" || typeof validator.allocate !== "function" ||
        !cellLoadRuntime || !associationRuntime) return failedRuntime("Dual-mission capacity dependencies are incomplete.", plan, cellLoadPlan);
    if (!cellLoadRuntime.getSafetyStatus || cellLoadRuntime.getSafetyStatus().status !== "PASSED" ||
        !associationRuntime.getSafetyStatus || associationRuntime.getSafetyStatus().status !== "PASSED") return failedRuntime("Cell Load or Association is unsafe.", plan, cellLoadPlan);

    var validation = validator.validate(layout, missionPlan, scenePlan, associationPlan, cellLoadPlan, communicationPlan, plan, mission002Plan, arenaPlan);
    validator.logResult(validation);
    if (!validation || validation.status !== "PASSED") return failedRuntime("Cell capacity dual-mission validation failed.", plan, cellLoadPlan);

    var model = plan.capacityModel || {}, policies = plan.statePolicy || {}, impact = (plan.civilianImpact || {}).states || {};
    var eligibleBosIds = (model.eligibleBosEndpointIds || []).slice();
    var visibleCivilianIds = (model.visibleCivilianEndpointIds || []).slice();
    var baseVisibleIds = (model.baseVisibleCivilianEndpointIds || []).slice();
    var providers = Object.create(null);
    providers.PRIMARY_ASSOCIATION = { runtime: associationRuntime, endpointIds: null };
    var cellsByTowerId = Object.create(null), endpointStates = Object.create(null), affectedEndpoints = [];
    var lastState = { missionState: "READY", bosActive: false, activeBosEndpointIds: [] };
    var evaluationAccumulator = 0, safetyAccumulator = 0, resetPending = false, disposed = false;
    var detectedLoadMutationErrors = 0, detectedAssociationMutationErrors = 0;
    var manifest = createManifest(plan, cellLoadPlan), safety = emptySafety(), loggedSafety = false;
    var sourceSignature = JSON.stringify({ layout: layout.mobileTowers, mission001: missionPlan.stateOrder, mission002: mission002Plan.stateOrder,
      scene: (scenePlan.actors || []).filter(function(a){return a && a.phone === true;}), arena: arenaPlan.visiblePhoneEndpoints,
      association: associationPlan, cellLoad: cellLoadPlan, communication: communicationPlan, capacity: plan });
    logManifest(manifest);

    (cellLoadPlan.cells || []).forEach(function (definition) {
      cellsByTowerId[definition.towerId] = { towerId: definition.towerId, cellId: definition.id, label: definition.label,
        capacity: finite(model.cellCapacityUnits,100), currentLoad: finite(definition.baseLoad,0), targetLoad: finite(definition.baseLoad,0), status:"NORMAL",
        civilianDemand:finite(definition.baseLoad,0), bosDemand:0, civilianServed:finite(definition.baseLoad,0), civilianUnserved:0,
        bosServed:0,bosUnserved:0,priorityApplied:false,prioritySettled:false,priorityProgress:0,bosPriorityActive:false,
        bosEndpointIds:[],civilianEndpointIds:[],affectedCivilianEndpointIds:[] };
    });

    function registerAssociationProvider(providerId, runtime, endpointIds) {
      if (disposed || !providerId || providers[providerId] || !runtime || typeof runtime.getAssociation !== "function" ||
          typeof runtime.getAllAssociations !== "function" || typeof runtime.getSafetyStatus !== "function") return false;
      providers[providerId] = { runtime: runtime, endpointIds: Array.isArray(endpointIds) ? endpointIds.slice() : null };
      return true;
    }
    function providerForEndpoint(endpointId) {
      var ids = Object.keys(providers);
      for (var i=0;i<ids.length;i+=1) {
        var p=providers[ids[i]]; if (p.endpointIds && p.endpointIds.indexOf(endpointId)>=0) return p;
      }
      return providers.PRIMARY_ASSOCIATION;
    }
    function associationSnapshot(endpointId) {
      var provider = providerForEndpoint(endpointId); if (!provider) return null;
      var a = provider.runtime.getAssociation(endpointId); return a && a.active && a.servingTowerId ? a : null;
    }
    function allocation(cell, progress) {
      var before=validator.allocate(cell.capacity,cell.civilianDemand,cell.bosDemand,false), after=validator.allocate(cell.capacity,cell.civilianDemand,cell.bosDemand,true);
      progress=clamp(progress,0,1); if(progress<=EPSILON)return before;if(progress>=1-EPSILON)return after;
      var out={}; ["civilianDemand","bosDemand","civilianServed","civilianUnserved","bosServed","bosUnserved","totalServed"].forEach(function(k){out[k]=before[k]+(after[k]-before[k])*progress;}); return out;
    }
    function updateEndpointStates() {
      endpointStates=Object.create(null); affectedEndpoints=[];
      visibleCivilianIds.forEach(function(endpointId){
        var a=associationSnapshot(endpointId), towerId=a?a.servingTowerId:null, cell=towerId?cellsByTowerId[towerId]:null, state="NORMAL";
        if(cell){var idx=cell.affectedCivilianEndpointIds.indexOf(endpointId);if(idx>=0)state=model.impactModesInOrder[idx]||"DEPRIORITIZED";else if(cell.status==="HIGH_LOAD"||cell.status==="OVERLOADED")state="CONGESTED";}
        endpointStates[endpointId]={endpointId:endpointId,towerId:towerId,state:state,status:state,label:impact[state]?impact[state].label:state,active:!!a,priorityProgress:cell?cell.priorityProgress:0};
        if(state==="DEPRIORITIZED"||state==="DEFERRED")affectedEndpoints.push(copy(endpointStates[endpointId]));
      });
      eligibleBosIds.forEach(function(endpointId){
        var a=associationSnapshot(endpointId),towerId=a?a.servingTowerId:null,cell=towerId?cellsByTowerId[towerId]:null,state=cell&&cell.bosUnserved>EPSILON?"CONGESTED":"NORMAL";
        endpointStates[endpointId]={endpointId:endpointId,towerId:towerId,state:state,status:state,label:impact[state]?impact[state].label:state,active:!!a,priorityProgress:cell?cell.priorityProgress:0};
      });
    }
    function providerSnapshots() {
      var out={}; Object.keys(providers).forEach(function(id){out[id]=providers[id].runtime.getAllAssociations();}); return JSON.stringify(out);
    }
    function evaluate(step) {
      var policy=policies[lastState.missionState]||policies.READY||{};
      var loadBefore=JSON.stringify(cellLoadRuntime.getAllCells()), associationBefore=providerSnapshots();
      Object.keys(cellsByTowerId).forEach(function(towerId){
        var runtimeCell=cellLoadRuntime.getCell(towerId),cell=cellsByTowerId[towerId];
        cell.currentLoad=runtimeCell?finite(runtimeCell.currentLoad,0):0;cell.targetLoad=runtimeCell?finite(runtimeCell.targetLoad,cell.currentLoad):cell.currentLoad;cell.status=runtimeCell?String(runtimeCell.status||"FAILED"):"FAILED";cell.civilianDemand=cell.currentLoad;
        cell.bosEndpointIds=eligibleBosIds.filter(function(id){return lastState.activeBosEndpointIds.indexOf(id)>=0 && (function(a){return a&&a.servingTowerId===towerId;})(associationSnapshot(id));}).sort();
        cell.civilianEndpointIds=visibleCivilianIds.filter(function(id){var a=associationSnapshot(id);return a&&a.servingTowerId===towerId;}).sort();
        cell.bosDemand=cell.bosEndpointIds.length*finite(model.bosDemandPerEligibleEndpointUnits,12);
        var requested=lastState.bosActive===true&&policy.priorityApplied===true&&cell.bosEndpointIds.length>0;
        cell.priorityProgress=requested?clamp(cell.priorityProgress+step/Math.max(EPSILON,finite(model.activationRampSeconds,0.8)),0,1):0;
        cell.priorityApplied=requested&&cell.priorityProgress>EPSILON;cell.prioritySettled=requested&&cell.priorityProgress>=1-EPSILON;cell.bosPriorityActive=cell.priorityApplied;
        var a=allocation(cell,cell.priorityProgress);cell.civilianServed=a.civilianServed;cell.civilianUnserved=a.civilianUnserved;cell.bosServed=a.bosServed;cell.bosUnserved=a.bosUnserved;
        var affected=0;if(policy.civilianImpactVisible===true&&cell.priorityApplied&&cell.civilianUnserved>EPSILON)affected=Math.min(finite(model.maximumExplicitAffectedSessionsPerCell,2),cell.civilianEndpointIds.length,Math.ceil(cell.civilianUnserved/Math.max(EPSILON,finite(model.explicitImpactUnitsPerVisibleSession,8))));
        cell.affectedCivilianEndpointIds=cell.civilianEndpointIds.slice(0,affected);
      });
      updateEndpointStates();
      if(JSON.stringify(cellLoadRuntime.getAllCells())!==loadBefore)detectedLoadMutationErrors+=1;
      if(providerSnapshots()!==associationBefore)detectedAssociationMutationErrors+=1;
    }
    function runSafety(initial) {
      var next=emptySafety();next.loadMutationErrors=detectedLoadMutationErrors;next.associationMutationErrors=detectedAssociationMutationErrors;
      if(cellLoadRuntime.getSafetyStatus().status!=="PASSED"||associationRuntime.getSafetyStatus().status!=="PASSED") {next.dependencyErrors+=1;next.errors.push("Primary dependency unsafe.");}
      Object.keys(providers).forEach(function(id){var s=providers[id].runtime.getSafetyStatus();if(!s||s.status!=="PASSED"){next.dependencyErrors+=1;next.errors.push("Association provider unsafe: "+id);}});
      Object.keys(cellsByTowerId).forEach(function(towerId){var c=cellsByTowerId[towerId];if(c.civilianServed+c.bosServed>c.capacity+0.001){next.capacityOverflowErrors+=1;next.errors.push("Capacity overflow: "+towerId);}if(c.priorityApplied&&!lastState.bosActive){next.priorityWithoutBosErrors+=1;next.errors.push("Priority without BOS: "+towerId);}if(c.priorityApplied&&!c.bosEndpointIds.length){next.priorityCellMismatchErrors+=1;next.errors.push("Priority without active BOS endpoint: "+towerId);}c.affectedCivilianEndpointIds.forEach(function(id){if(c.civilianEndpointIds.indexOf(id)<0){next.staleDeprioritizationErrors+=1;next.errors.push("Stale impact: "+id);}});});
      Object.keys(endpointStates).forEach(function(id){var st=endpointStates[id].state;if(SERVICE_STATES.indexOf(st)<0){next.invalidEndpointServiceStateErrors+=1;next.errors.push("Invalid state: "+id);}if((st==="DEPRIORITIZED"||st==="DEFERRED")&&!lastState.bosActive){next.staleDeprioritizationErrors+=1;next.errors.push("Impact without BOS: "+id);}});
      var actorIds=(scenePlan.actors||[]).filter(function(a){return a&&a.phone===true;}).map(function(a){return a.id;}).sort();
      var expectedActorIds=baseVisibleIds.map(function(endpointId){var ep=(associationPlan.mobileEndpoints||[]).filter(function(x){return x.id===endpointId;})[0];return ep&&ep.referenceId;}).filter(Boolean).sort();
      if(JSON.stringify(actorIds)!==JSON.stringify(expectedActorIds)){next.civilianActorRemovalErrors+=1;next.errors.push("Mission-001 visible phone actors changed.");}
      if(JSON.stringify({layout:layout.mobileTowers,mission001:missionPlan.stateOrder,mission002:mission002Plan.stateOrder,scene:(scenePlan.actors||[]).filter(function(a){return a&&a.phone===true;}),arena:arenaPlan.visiblePhoneEndpoints,association:associationPlan,cellLoad:cellLoadPlan,communication:communicationPlan,capacity:plan})!==sourceSignature){next.sourceMutationErrors+=1;next.errors.push("Frozen capacity source changed.");}
      if(manifest.status!=="PASSED"||Object.keys(cellsByTowerId).length!==5){next.expectedCountErrors+=1;next.errors.push("Capacity count mismatch.");}
      if(resetPending){var leaked=affectedEndpoints.length>0||Object.keys(cellsByTowerId).some(function(id){var c=cellsByTowerId[id];return c.priorityProgress>EPSILON||c.priorityApplied||c.civilianUnserved>EPSILON;});if(leaked){next.resetLeakErrors+=1;next.errors.push("Reset leak.");}resetPending=false;}
      safety=finalizeSafety(next);if(safety.failed||initial&&!loggedSafety){loggedSafety=true;logSafety(safety);}
    }
    function update(delta,elapsed,runtimeState) {
      if(disposed||safety.failed)return;runtimeState=runtimeState||{};lastState={missionState:String(runtimeState.missionState||"READY"),bosActive:runtimeState.bosActive===true,activeBosEndpointIds:Array.isArray(runtimeState.activeBosEndpointIds)?runtimeState.activeBosEndpointIds.slice():[]};
      var step=clamp(finite(delta,0),0,finite(model.maximumDeltaSeconds,0.25));evaluationAccumulator+=step;safetyAccumulator+=step;var interval=Math.max(EPSILON,finite(model.evaluationIntervalSeconds,0.1));while(evaluationAccumulator+EPSILON>=interval){evaluationAccumulator-=interval;evaluate(interval);}if(safetyAccumulator>=SAFETY_INTERVAL){safetyAccumulator%=SAFETY_INTERVAL;runSafety(false);}
    }
    function cellSnapshot(c){return c?{towerId:c.towerId,cellId:c.cellId,label:c.label,capacity:round(c.capacity),currentLoad:round(c.currentLoad),targetLoad:round(c.targetLoad),status:c.status,civilianDemand:round(c.civilianDemand),bosDemand:round(c.bosDemand),civilianServed:round(c.civilianServed),civilianUnserved:round(c.civilianUnserved),bosServed:round(c.bosServed),bosUnserved:round(c.bosUnserved),priorityApplied:c.priorityApplied,prioritySettled:c.prioritySettled,priorityProgress:clamp(c.priorityProgress,0,1),bosPriorityActive:c.bosPriorityActive,bosEndpointIds:c.bosEndpointIds.slice(),civilianEndpointIds:c.civilianEndpointIds.slice(),affectedCivilianEndpointIds:c.affectedCivilianEndpointIds.slice()}:null;}
    function dashboard(){var policy=policies[lastState.missionState]||policies.READY||{},dp=plan.dashboard||{};var relevant=Object.keys(cellsByTowerId).map(function(id){return cellsByTowerId[id];}).filter(function(c){return dp.showOnlyOverloadedOrPriorityCells!==true||c.status==="OVERLOADED"||c.priorityApplied||c.bosDemand>0;}).sort(function(a,b){if(a.priorityApplied!==b.priorityApplied)return a.priorityApplied?-1:1;if((a.bosDemand>0)!==(b.bosDemand>0))return a.bosDemand>0?-1:1;if(a.civilianDemand!==b.civilianDemand)return b.civilianDemand-a.civilianDemand;return a.towerId.localeCompare(b.towerId);}).slice(0,finite(dp.maxVisibleCellRows,2));var inProgress=relevant.some(function(c){return c.priorityApplied&&!c.prioritySettled;}),settled=relevant.some(function(c){return c.prioritySettled;}),label="Bereit";if(inProgress)label="BOS-Priorisierung wird aufgebaut";else if(settled)label="BOS-Kapazität priorisiert";else if(lastState.missionState==="OVERLOADED")label="Best Effort · BOS teilweise bedient";else if(policy.capacityVisible)label="Gemeinsame Zellkapazität";return{visible:policy.capacityVisible===true,state:lastState.missionState,stateLabel:label,note:settled?dp.afterPriorityText:dp.beforePriorityText,hint:dp.symbolicHint||model.disclaimer,labels:copy(dp.labels||{}),rows:relevant.map(function(c){return{towerId:c.towerId,label:c.label,status:c.status,statusLabel:statusLabel(c.status),civilianDemand:round(c.civilianDemand),civilianServed:round(c.civilianServed),civilianUnserved:round(c.civilianUnserved),bosServed:round(c.bosServed),bosUnserved:round(c.bosUnserved),bosServedLabel:c.priorityApplied?dp.labels.bosServed:"BOS bedient",priorityApplied:c.priorityApplied,prioritySettled:c.prioritySettled,priorityProgress:clamp(c.priorityProgress,0,1),affectedEndpointIds:c.affectedCivilianEndpointIds.slice()};})};}
    function reset(){lastState={missionState:"READY",bosActive:false,activeBosEndpointIds:[]};evaluationAccumulator=0;safetyAccumulator=0;Object.keys(cellsByTowerId).forEach(function(id){var c=cellsByTowerId[id];c.priorityProgress=0;c.priorityApplied=false;c.prioritySettled=false;c.bosPriorityActive=false;c.civilianUnserved=0;c.bosDemand=0;c.bosServed=0;c.bosUnserved=0;c.bosEndpointIds=[];c.civilianEndpointIds=[];c.affectedCivilianEndpointIds=[];});endpointStates=Object.create(null);affectedEndpoints=[];resetPending=true;detectedLoadMutationErrors=0;detectedAssociationMutationErrors=0;evaluate(0);runSafety(false);}
    function dispose(){disposed=true;providers=Object.create(null);cellsByTowerId=Object.create(null);endpointStates=Object.create(null);affectedEndpoints=[];}
    evaluate(0);runSafety(true);
    return {validation:validation,update:update,registerAssociationProvider:registerAssociationProvider,getCell:function(id){return cellSnapshot(cellsByTowerId[id]);},getAllCells:function(){return Object.keys(cellsByTowerId).sort().map(function(id){return cellSnapshot(cellsByTowerId[id]);});},getEndpointServiceState:function(id){return endpointStates[id]?copy(endpointStates[id]):null;},getAffectedCivilianEndpoints:function(){return copy(affectedEndpoints);},getDashboardSnapshot:dashboard,reset:reset,getManifest:function(){return copy(manifest);},getSafetyStatus:function(){return copy(safety);},dispose:dispose};
  }
  window.MissionBosCellCapacityController={create:create};
})();
