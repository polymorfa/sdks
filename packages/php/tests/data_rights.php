<?php

declare(strict_types=1);

nativeCases([
    ['GET', '/platform/data/inventory?locale=pt-BR', null, ['success' => true, 'data' => ['scope' => 'team', 'locale' => 'pt-BR', 'activeRegions' => ['platform', 'br']]], fn ($c) => $c->data->getInventory('pt-BR')],
    ['GET', '/platform/data/exports', null, ['success' => true, 'data' => ['items' => []]], fn ($c) => $c->data->listExports()],
    ['POST', '/platform/data/exports', ['locale' => 'en'], ['success' => true, 'data' => ['id' => 'exp-1', 'status' => 'queued']], fn ($c) => $c->data->createExport(['locale' => 'en'])],
    ['POST', '/platform/data/exports', null, ['success' => true, 'data' => ['id' => 'exp-2', 'status' => 'queued']], fn ($c) => $c->data->createExport()],
    ['GET', '/platform/data/exports/exp-1', null, ['success' => true, 'data' => ['id' => 'exp-1', 'status' => 'ready']], fn ($c) => $c->data->getExport('exp-1')],
    ['POST', '/platform/data/exports/exp-1/parts/part-1/download-link', null, ['success' => true, 'data' => ['downloadUrl' => '/platform/data/exports/exp-1/parts/part-1/download?token=tok', 'singleUse' => true]], fn ($c) => $c->data->issueDownloadLink('exp-1', 'part-1')],
    ['GET', '/platform/data/requests', null, ['success' => true, 'data' => ['items' => []]], fn ($c) => $c->data->listRequests()],
    ['POST', '/platform/data/requests', ['requestType' => 'rectification', 'jurisdiction' => 'lgpd', 'details' => 'Fix'], ['success' => true, 'data' => ['id' => 'req-1', 'status' => 'open']], fn ($c) => $c->data->createRequest(['requestType' => 'rectification', 'jurisdiction' => 'lgpd', 'details' => 'Fix'])],
    ['DELETE', '/platform/projects/proj-1', null, ['success' => true, 'data' => ['commandId' => 'cmd-1', 'operationId' => 'op-1', 'status' => 'deleting', 'connectionsQueued' => 2]], fn ($c) => $c->projects->delete('proj-1')],
], fn ($credential, $url) => new Polymorfa\Client($credential, baseUrl: $url));

$history = [];
$zipClient = new Polymorfa\Client($credential, http: mocked([new \GuzzleHttp\Psr7\Response(200, ['Content-Type' => 'application/zip'], "PK\x03\x04")], $history));
check($zipClient->data->downloadPart('exp-1', 'part-1', 'tok')->data === "PK\x03\x04", 'Binary export download returns ZIP bytes');
echo "Data rights and project deletion passed.\n";
