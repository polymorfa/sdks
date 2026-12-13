<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * @phpstan-import-type Mode from SignalCustodyModels
 * @phpstan-import-type ObservationPatch from ConnectionModels
 * @phpstan-import-type Hms from ConnectionModels
 * @phpstan-type ConnectionMethodKind 'linked_devices'|'official_api'
 * @phpstan-type LinkRegion 'eu'|'br'|'auto'
 * @phpstan-type Method 'qr'|'pairing'
 * @phpstan-type TestingConfiguration array{profile?:array{name?:string,status?:string},accountType?:'whatsapp_app'|'business_app'|'meta_cloud'|'meta_coexistence',primaryPlatform?:'android'|'ios',replyBehavior?:'off'|'echo',failureScenario?:'none'|'reject-send',historyFixtureId?:string}
 * @phpstan-type Configuration array{observation?:ObservationPatch,hms?:Hms,testing?:array{method?:'linked_device'|'cloud_api'|'hybrid',tier?:'standard'|'pro',country?:string,configuration?:TestingConfiguration,editable?:list<'profile.name'|'profile.status'|'accountType'|'primaryPlatform'|'replyBehavior'|'failureScenario'|'historyFixtureId'>},connectionPreference?:'cloud'|'linked'|'both',connectionEnforcement?:'prefer'|'force',methods?:list<Method>,defaultMethod?:Method|null,prefillPhone?:string,allowPhoneChange?:bool,historySync?:array{delivery?:'descriptor',consent?:'ask'|'force_on'|'force_off',mode?:'metadata_only'|'deliver',requestFull?:bool}}
 * @phpstan-type CreateInput array{purpose?:'initial',signalMode?:Mode,billingControls?:array{limitCredits:int|float|null,priority:int},connectionGoal?:'single'|'hybrid',projectId?:string,region?:LinkRegion,autoRegionTarget?:'connection'|'customer',customerId?:string,externalId?:string,configuration?:Configuration}|array{purpose:'add_method',connection:string,addMethod:ConnectionMethodKind,connectionGoal?:'hybrid',projectId?:string,region?:LinkRegion,autoRegionTarget?:'connection'|'customer',configuration?:Configuration}
 * @phpstan-type Link array{purpose:'initial'|'add_method'|'reauthorization',connectionGoal:'single'|'hybrid',addMethod?:ConnectionMethodKind,id:string,url:string,connection:string,expiresAt:?string,region?:LinkRegion,autoRegionTarget?:'connection'|'customer',candidateRegions?:list<'eu'|'br'>}
 * @phpstan-type Status array{purpose:'initial'|'add_method'|'reauthorization',connectionGoal:'single'|'hybrid',addMethod?:ConnectionMethodKind,hybridPhase:'cloud_setup'|'linked_pairing'|'repair_linked'|'ready'|null,id:string,status:'pending'|'opened'|'linked'|'connected'|'failed'|'cancelled',connection:string,expiresAt:?string,openedAt:?string,connectedAt:?string,errorCode:?string}
 * @phpstan-type Availability array{allowed:bool,addMethod:ConnectionMethodKind|null,methods:list<array{kind:ConnectionMethodKind,status:string,enabled:bool}>,resumeQuickLinkId:?string}
 */
final class QuickLinkModels
{
    private function __construct()
    {
    }
}
