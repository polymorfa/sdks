<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * @phpstan-type ScopeKind 'team'|'project'|'customer'|'connection'
 * @phpstan-type Scope array{kind:ScopeKind,id:string}
 * @phpstan-type Version array{version:string,textDigest:string,locale:'en'|'pt-BR',terms:string,withdrawal:string,settingRevision:int,publishedAt:string}
 * @phpstan-type Acceptance array{id:string,action:'accept'|'withdraw',version:string,acceptedAt:string|null,withdrawnAt:string|null,evidence:'explicit'|'legacy'}
 * @phpstan-type Terms array{key:string,title:string,scope:Scope,allowedScopes:list<ScopeKind>,waiver:array{type:'none'|'ban_credit',trigger:'none'|'while_on'|'per_use',days:int},termsUrl:string,publication:'pending'|'published',current:Version|null,accepted:bool,acceptance:Acceptance|null}
 * @phpstan-type ListParams array{scopeKind?:ScopeKind,scopeId?:string,locale?:'en'|'pt-BR'}
 * @phpstan-type AcceptInput array{scope:Scope,version:string,textDigest:string,locale:'en'|'pt-BR'}
 */
final class FeatureTermsModels
{
    private function __construct()
    {
    }
}
