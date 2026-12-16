<?php

declare(strict_types=1);

nativeCases([
    ['DELETE', '/platform/projects/proj-1', null, ['success' => true, 'data' => ['commandId' => 'cmd-1', 'operationId' => 'op-1', 'status' => 'deleting', 'connectionsQueued' => 2]], fn ($c) => $c->projects->delete('proj-1')],
], fn ($credential, $url) => new Polymorfa\Client($credential, baseUrl: $url));
echo "Project deletion passed.\n";
