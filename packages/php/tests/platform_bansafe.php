<?php

declare(strict_types=1);
$health = ['health' => null,'band' => 'unknown','healthSource' => 'unavailable','healthEstimatorVersion' => null,'healthEvaluatedAt' => null,'healthFeatureCoverage' => null,'healthReliability' => 'unavailable','healthUnavailableReason' => null,'healthExplanation' => null,'observedAccountState' => null];
$number = $health + ['connectionId' => 'sid','connection' => 'connection','phoneNumber' => '+15555555555','projectId' => 'project','enforcement' => null];
$finding = ['id' => null,'key' => 'delivery','title' => 'Delivery','summary' => 'No samples','fix' => 'Collect measurements','status' => 'not_measured','severity' => null,'occurrences' => 0,'reopenedCount' => 0,'evidence' => [],'connectionId' => 'sid','connection' => 'connection','phoneNumber' => '+15555555555','firstSeenAt' => null,'lastSeenAt' => null,'acknowledgedAt' => null,'acknowledgedBy' => null,'acknowledgementNote' => null,'snoozedUntil' => null,'resolvedAt' => null,'resolveReason' => null];
$detail = $number + ['warmup' => ['enabled' => false,'tenureSource' => null,'tenureDay' => 0,'allowance' => null,'sentToday' => null,'resetsAt' => null,'curve' => []],'findings' => [$finding],'liftRequires' => null,'appealState' => 'none'];
$signal = ['key' => 'delivery','label' => 'Delivery','group' => 'delivery','kind' => 'code_counts','unit' => 'count','description' => 'Delivery responses'];
$collection = ['state' => 'stale','latestFlushedAt' => null,'latestReceivedAt' => null,'freshUntil' => null,'recordVersion' => 1,'collectorVersion' => null,'partial' => true,'droppedRecords' => 3];
$snapshot = ['bucketStart' => '2026-10-11T00:00:00Z','flushedAt' => '2026-10-11T00:00:00Z','receivedAt' => '2026-10-11T00:00:00Z','partial' => true,'recordVersion' => 1,'signals' => [$signal + ['measured' => true,'value' => null,'sampleSize' => 2,'codes' => [['code' => 429,'count' => 2]]]]];
$telemetry = ['connectionId' => 'sid','connection' => 'connection','projectId' => 'project','collection' => $collection,'snapshot' => $snapshot];
$action = ['id' => 'action','connectionId' => 'sid','connection' => 'connection','projectId' => 'project','mode' => 'clear','action' => 'slow_down','status' => 'succeeded','health' => 95,'threshold' => 40,'healthSource' => 'rules_v1','estimatorVersion' => 'rules-v1.0','slowDownMps' => 0.5,'evaluatedAt' => 'now','createdAt' => 'now','completedAt' => 'now','outcome' => 'cleared'];
$enforcement = $health + ['connectionId' => 'sid','connection' => 'connection','phoneNumber' => '+15555555555','projectId' => 'project','rung' => 'notify','previousRung' => 'none','teamFloor' => 'none','reason' => 'Fixture','source' => 'operator','throughputPerMinute' => null,'blocksUnsolicited' => false,'suspended' => false,'blockingFindings' => [],'startedAt' => 'now','eligibleLiftAt' => null,'liftRequires' => 'Review','operatorHold' => true,'appealState' => 'requested','state' => 'applying'];
$incident = ['id' => 'incident','connectionId' => 'sid','connection' => 'connection','phoneNumber' => '+15555555555','projectId' => 'project','kind' => 'customer_report','source' => 'customer','resolution' => 'unresolved','ambiguous' => true,'startedAt' => 'now','endsAt' => null,'closedAt' => null,'closedBy' => null,'claimId' => null,'note' => 'Fixture','reportedBy' => 'customer','createdAt' => 'now'];
$claim = ['id' => 'claim','incidentId' => 'incident','connectionId' => 'sid','connection' => 'connection','phoneNumber' => '+15555555555','projectId' => 'project','status' => 'under_review','verdict' => 'inconclusive','windowStart' => 'now','windowEnd' => 'now','measuredCents' => 0.000001,'capCents' => 12.345678,'amountCents' => 0.125,'evidence' => ['attributionRuleVersion' => 1,'windowDays' => 7,'deviceEvidence' => false,'otherDevices' => 0,'restrictedInWindow' => true,'criticalFindingDays' => 2,'sharedConnection' => false,'measuredHours' => 1.5],'summary' => 'Fixture','reason' => 'Evidence pending','decidedAt' => null,'paidAt' => null,'createdAt' => 'now'];
$waived = array_replace($claim, ['status' => 'denied','verdict' => 'linked_device_interactive','amountCents' => 0,'evidence' => ['attributionRuleVersion' => 3,'windowDays' => 30,'deviceEvidence' => false,'otherDevices' => 0,'restrictedInWindow' => false,'criticalFindingDays' => 0,'sharedConnection' => false,'simultaneousCalls' => false,'linkedDeviceInteractive' => true,'measuredHours' => 0]]);
$page = fn ($data) => ['data' => [$data],'page' => ['nextCursor' => null,'hasMore' => false]];
$envelope = fn ($data) => ['data' => $data];
$created = ['incidentId' => 'incident','created' => true,'connectionId' => 'sid','connection' => 'connection','occurredAt' => 'now'];
nativeCases([
 ['GET','/platform/bansafe/health?projectId=project&limit=2',null,$page($number),fn ($c) => $c->banSafe->listHealth(['projectId' => 'project','limit' => 2])],
 ['GET','/platform/bansafe/health/connection',null,$envelope($detail),fn ($c) => $c->banSafe->getHealth('connection')],
 ['GET','/platform/bansafe/health/connection/history?since=now&limit=2',null,$envelope(['connectionId' => 'sid','connection' => 'connection','points' => [$health]]),fn ($c) => $c->banSafe->listHealthHistory('connection', ['since' => 'now','limit' => 2])],
 ['GET','/platform/bansafe/signals',null,$envelope([$signal]),fn ($c) => $c->banSafe->listSignals()],
 ['GET','/platform/bansafe/telemetry/connection',null,$envelope($telemetry),fn ($c) => $c->banSafe->getTelemetry('connection')],
 ['GET','/platform/bansafe/telemetry/connection/history?since=now&until=later&limit=2',null,$page($snapshot),fn ($c) => $c->banSafe->listTelemetryHistory('connection', ['since' => 'now','until' => 'later','limit' => 2])],
 ['GET','/platform/bansafe/collection?projectId=project',null,$page(['connectionId' => 'sid','connection' => 'connection','projectId' => 'project','collection' => $collection]),fn ($c) => $c->banSafe->listCollection(['projectId' => 'project'])],
 ['GET','/platform/bansafe/health-actions?connection=connection&status=succeeded',null,$page($action),fn ($c) => $c->banSafe->listHealthActions(['connection' => 'connection','status' => 'succeeded'])],
 ['GET','/platform/bansafe/findings?connection=connection&severity=warning',null,$page($finding),fn ($c) => $c->banSafe->listFindings(['connection' => 'connection','severity' => 'warning'])],
 ['GET','/platform/bansafe/enforcement?rung=notify',null,$page($enforcement),fn ($c) => $c->banSafe->listEnforcement(['rung' => 'notify'])],
 ['GET','/platform/bansafe/incidents?connection=connection',null,$page($incident),fn ($c) => $c->banSafe->listIncidents(['connection' => 'connection'])],
 ['POST','/platform/bansafe/incidents',['connection' => 'connection','occurredAt' => 'now','note' => 'Fixture'],$envelope($created),fn ($c) => $c->banSafe->createIncident(['connection' => 'connection','occurredAt' => 'now','note' => 'Fixture'], new Polymorfa\RequestOptions(idempotencyKey:'incident-key'))],
 ['POST','/platform/bansafe/incidents/incident/retract',null,$envelope($incident),fn ($c) => $c->banSafe->retractIncident('incident')],
 ['GET','/platform/bansafe/claims?status=under_review',null,$page($claim),fn ($c) => $c->banSafe->listClaims(['status' => 'under_review'])],
 ['GET','/platform/bansafe/claims/claim',null,$envelope($claim),fn ($c) => $c->banSafe->getClaim('claim')],
 ['GET','/platform/bansafe/claims/waived',null,$envelope($waived),fn ($c) => $c->banSafe->getClaim('waived')],
], fn ($credential, $url) => new Polymorfa\Client($credential, baseUrl:$url));
check($number['health'] === null && $number['band'] === 'unknown', 'Unavailable health remains distinct from a healthy score');
check($claim['measuredCents'] === 0.000001 && $claim['amountCents'] === 0.125, 'BanSafe fractional credits retained');
