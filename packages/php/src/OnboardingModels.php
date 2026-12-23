<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * @phpstan-type ConnectionMethodKind 'linked_devices'|'official_api'
 * @phpstan-type Scope array{scope:'team'}|array{scope:'project',projectId:string}|array{scope:'connection',projectId:string,connection:string}
 * @phpstan-type RoutingPolicy array{scope:'team'|'project'|'connection',revision:string,prefer:ConnectionMethodKind|null,allowedTransports:list<ConnectionMethodKind>}
 * @phpstan-type SetPolicy array{expectedRevision:string,prefer:ConnectionMethodKind|null,allowedTransports:list<ConnectionMethodKind>}
 * @phpstan-type LinkState array{revision:string,paused:bool,connections:list<array{kind:ConnectionMethodKind,status:string,enabled:bool}>}
 * @phpstan-type PolicyValues array{presenceMode:'off'|'events'|'cache',typingMode:'off'|'events'|'cache',labelMode:'off'|'events'|'cache'|'project',quickReplyMode:'off'|'events'|'cache'}
 * @phpstan-type ProjectPolicy array{projectId:string,presenceMode:'off'|'events'|'cache',typingMode:'off'|'events'|'cache',labelMode:'off'|'events'|'cache'|'project',quickReplyMode:'off'|'events'|'cache'}
 * @phpstan-type ConnectionPolicy array{connectionName:string,projectId:string,project:PolicyValues,override:array{presenceMode:'off'|'events'|'cache'|'inherit',typingMode:'off'|'events'|'cache'|'inherit',labelMode:'off'|'events'|'cache'|'project'|'inherit',quickReplyMode:'off'|'events'|'cache'|'inherit'},effective:PolicyValues}
 * @phpstan-type Signup array{quicklinkId:string,projectId?:string,result?:array{code:string,wabaId:string,phoneNumberId:string,coexistence?:bool,historySync?:bool}}
 */
final class OnboardingModels
{
    private function __construct()
    {
    }
}
