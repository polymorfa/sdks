<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * Request and response shapes for PHPStan and IDEs. Responses can carry fields and values these types do not list.
 * @phpstan-type Success array{success:bool,message?:string}
 * @phpstan-type Identity array{id?:string,phoneNumber?:string,bsuid?:string,username?:string}
 * @phpstan-type ResolvedIdentity array{id?:string,phoneNumber?:string,bsuid?:string,username?:string,keyRequired?:bool}
 * @phpstan-type Contact array{id:string,name:string,pushName:string,phoneNumber?:string,bsuid?:string,username?:string,businessName?:string,profileUrl?:string}
 * @phpstan-type ContactCheck array{exists:bool,id?:string,phoneNumber?:string,bsuid?:string,username?:string}
 * @phpstan-type UserInfo array{id:string,status:string,pictureId:string,verifiedName:string,devices:list<array{id:string,phoneNumber?:string,bsuid?:string,username?:string,device:int}>,phoneNumber?:string,bsuid?:string,username?:string}
 * @phpstan-type BusinessProfile array{encryption?:'end_to_end'|'hybrid'|'not_end_to_end',id:string,phoneNumber?:string,bsuid?:string,username?:string,address:string,email:string,description:string,websites:list<string>,coverPhotoId:string,categories:list<array{id:string,name:string}>,options:array<string,string>,hoursTimeZone:string,hours:list<array{dayOfWeek:string,mode:string,openTime:string,closeTime:string}>}
 * @phpstan-type OwnUsername array{username:?string,state:?string,hasKey:bool}
 * @phpstan-type UsernameAvailability array{available:bool,suggestions:list<string>}
 * @phpstan-type Profile array{username?:string,name:string,status:string,profilePicUrl?:string,phonePlatform?:'android'|'ios'|'meta_cloud'|'unknown',accountType?:'whatsapp_app'|'business_app'|'meta_cloud'|'meta_coexistence'}
 * @phpstan-type Privacy array{groupAdd:string,lastSeen:string,status:string,profile:string,readReceipts:string,online:string,callAdd:string,messages:string,defense:string,stickers:string}
 * @phpstan-type Label array{id:string,name:string,color:int,orderIndex?:int,chatCount?:int,observedAt?:string}
 * @phpstan-type LabelCollection array{policy:'off'|'events'|'cache'|'project',status:'disabled'|'unknown'|'partial'|'fresh',unknownReason?:'observation_disabled'|'not_retained'|'not_observed'|'expired',observedAt?:string,expiresAt?:string,labels:list<Label>}
 * @phpstan-type LabelRead list<Label>|LabelCollection
 * @phpstan-type Presence array{authoritative:false,desired?:'available'|'unavailable',desiredAt?:string,lastSent?:'available'|'unavailable',lastSentAt?:string}
 * @phpstan-type ChatState array{sender:string,state:'composing'|'paused',media?:string,observedAt:string,stale:bool}
 * @phpstan-type ChatPresence array{policy:'off'|'events'|'cache',status:'unknown'|'fresh'|'stale',unknownReason?:'disabled'|'not_observed'|'suspended',available?:bool,lastSeen?:string,observedAt?:string,subscriptionExpiresAt?:string,stale:bool,typingPolicy:'off'|'events'|'cache',typingStatus:'unknown'|'fresh'|'stale',typingUnknownReason?:'disabled'|'not_observed'|'suspended',chatState?:ChatState}
 */
final class Models
{
    private function __construct()
    {
    }
}
