<?php

declare(strict_types=1);

namespace Polymorfa;

/**
 * @phpstan-type HistoryMessage array{id:string,senderPhone:string,text:string,timestamp:int,fromMe:bool}
 * @phpstan-type Fixture 'message.received'|'message.ack'|'message.failed'|'call.received'|'call.missed'|'call.ended'|'connection.status'|'connection.restriction_updated'|'template.status'
 * @phpstan-type Overrides array{text?:string,from?:string,pushName?:string,mediaType?:'image'|'video'|'audio'|'document'|'sticker',caption?:string,ackStatus?:'delivered'|'read'|'played'|'error',messageId?:string,failureReason?:'invalid_recipient'|'connection_not_connected'|'ack_timeout'|'send_failed'|'blocked_by_safety',video?:bool,durationSeconds?:int,callEndReason?:'user_hangup'|'timeout'|'lost_connection'|'rejected'|'call_restricted',restrictionActive?:bool,status?:'CONNECTING'|'CONNECTED'|'DISCONNECTED',statusReason?:'SCAN_QR'|'AUTO_RECONNECT'|'FAILED'|'MANUAL_STOP'|'QR_TIMEOUT'|'LOGGED_OUT'|'TEMPORARY_BAN'|'STREAM_ERROR',templateName?:string,templateStatus?:'APPROVED'|'REJECTED',reason?:string}
 * @phpstan-type Trigger array{event:Fixture,overrides?:Overrides,fromConnection?:string}
 * @phpstan-type TriggerResult array{event:Fixture,connection:string,delivery:'generated'|'simulated',eventId:?string,source:'test'|'runtime'}
 * @phpstan-type AccountModeInput array{accountType:'whatsapp_app'|'business_app'|'meta_cloud'|'meta_coexistence',primaryPlatform?:'android'|'ios'}
 * @phpstan-type AccountMode array{connection:string,accountType:'whatsapp_app'|'business_app'|'meta_cloud'|'meta_coexistence',primaryPlatform:'android'|'ios'|null,changed:bool,unlinkedDevices:list<int>}
 * @phpstan-type Phone array{connection:string,phone:string,online:bool,devices:list<array{deviceId:int}>}
 * @phpstan-type Method 'linked_device'|'cloud_api'|'hybrid'
 * @phpstan-type Action 'phone.read'|'phone.send'|'phone.unlink'|'phone.account_mode'|'cloud.read'|'cloud.inbound'|'cloud.messages.read'|'cloud.outbound.read'|'cloud.status'|'cloud.override'|'events.trigger'|'history.fixture'
 * @phpstan-type Connection array{connection:string,method:Method,tier:'standard'|'pro',actions:list<Action>}
 * @phpstan-type Handler 'linked_device'|'cloud_api'
 * @phpstan-type FailureCode 130472|131026|131047|131049|131051
 * @phpstan-type DeliveryOverride array{overrideId:string,to:string,outcome:'hold'|'fail',error?:array{code:int},expiresAt:string}
 * @phpstan-type DeliveryOverrideInput array{to:string,outcome:'hold'|'fail',error?:array{code:FailureCode},expiresInSeconds?:int}
 * @phpstan-type CloudOutbound array{messageId:string,to:string,type:string,text?:string,status:'sent'|'held'|'delivered'|'read'|'failed',handledBy:Handler,overrideId?:string,error?:array{code:int,title:string},createdAt:string,updatedAt:string}
 * @phpstan-type CloudMessage array{direction:'outbound',messageId:string,to:string,type:string,text?:string,status:'sent'|'held'|'delivered'|'read'|'failed',handledBy:Handler,overrideId?:string,error?:array{code:int,title:string},createdAt:string,updatedAt:string}|array{direction:'inbound',messageId:string,from:string,type:string,text?:string,status:'pending'|'received'|'read'|'failed',handledBy:Handler,createdAt:string,updatedAt:string}
 * @phpstan-type Cloud array{connection:string,businessNumber:string,method:'cloud_api'|'hybrid',overrides:list<DeliveryOverride>,messages:list<CloudOutbound>,failureCodes?:list<array{code:int,title:string}>}
 * @phpstan-type CloudOutboundPage array{data:list<CloudOutbound>,nextCursor:string|null}
 * @phpstan-type CloudMessagePage array{data:list<CloudMessage>,nextCursor:string|null}
 * @phpstan-type CloudOutboundParams array{after?:string,limit?:int}
 * @phpstan-type CloudMessageParams array{after?:string,limit?:int,customer?:string}
 * @phpstan-type CloudInboundInput array{from:string,message:array{type:'text',text:string}}
 * @phpstan-type CloudInbound array{messageId:string,acceptedAt:string}
 * @phpstan-type CloudStatusInput array{status:'delivered'|'read'|'failed',error?:array{code:FailureCode}}
 */
final class TestingModels
{
    private function __construct()
    {
    }
}
