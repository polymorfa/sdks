<?php

declare(strict_types=1);
$team = ['id' => 'team','externalId' => 'ext','name' => 'Team','slug' => null,'email' => 'team@example.com','timezone' => null,'creditBalanceCents' => 1.234567,'lowBalanceThresholdCents' => 50,'billingEmail' => null,'status' => 'active','plan' => 'payg','planStatus' => null,'isActive' => true,'createdAt' => 1,'updatedAt' => 2];
$member = ['_id' => 'member','_creationTime' => 1,'teamId' => 'team','userId' => 'user','email' => 'u@example.com','name' => null,'role' => 'owner','status' => 'active','invitedAt' => null,'joinedAt' => 2];
$project = ['id' => 'project','teamId' => 'team','name' => 'Project','slug' => 'project','icon' => ['type' => 'emoji','value' => '🐈'],'defaultTier' => 'free','isActive' => true];
$stats = $project;
unset($stats['id']);
$stats += ['_id' => 'project','_creationTime' => 1,'activeConnections' => 0,'totalConnections' => 1,'totalMessages' => 2,'lastActivity' => null,'iconUrl' => null];
$connection = ['id' => 'connection','name' => 'support','method' => 'linked_device','status' => 'connected','canBeAbsorbed' => false];
$cases = [
 ['GET','/platform/team',null,['data' => $team],fn ($c) => $c->teams->retrieve()],
 ['GET','/platform/members',null,['data' => [$member]],fn ($c) => $c->members->list()],
 ['GET','/platform/projects',null,['data' => [$stats]],fn ($c) => $c->projects->list()],
 ['POST','/platform/projects',['name' => 'Project','icon' => ['type' => 'emoji','value' => '🐈'],'defaultTier' => 'free'],['data' => $project],fn ($c) => $c->projects->create(['name' => 'Project','icon' => ['type' => 'emoji','value' => '🐈'],'defaultTier' => 'free'])],
 ['GET','/platform/projects/project/hybrid-merge-candidates',null,['data' => [['connections' => [$connection, [...$connection, 'id' => 'other-connection', 'method' => 'cloud_api']],'eligible' => false,'ineligibleReason' => 'hms_enabled']]],fn ($c) => $c->projects->listHybridMergeCandidates('project')],
];
nativeCases($cases, fn ($credential, $url) => new Polymorfa\Client($credential, baseUrl:$url));
