<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse, ChannelModels, Models, RequestOptions};

/**
 * @phpstan-import-type Channel from ChannelModels
 * @phpstan-import-type CreateChannel from ChannelModels
 * @phpstan-import-type ChannelMessage from ChannelModels
 * @phpstan-import-type MessagesParams from ChannelModels
 * @phpstan-import-type UpdatesParams from ChannelModels
 * @phpstan-import-type Reaction from ChannelModels
 * @phpstan-import-type LiveUpdates from ChannelModels
 * @phpstan-import-type Accepted from ChannelModels
 * @phpstan-import-type Success from Models
 */
final class Channels extends Resource
{
    /** @return ApiResponse<array{success:bool,data:list<Channel>}> */
    public function list(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:list<Channel>}> */
        return $this->request('GET', self::path($connection), options:$options);
    }
    /** @param CreateChannel $body
     * @return ApiResponse<array{success:bool,data:Channel|Accepted}> */
    public function create(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:Channel|Accepted}> */
        return $this->request('POST', self::path($connection), $body, options:$options);
    }
    /** @return ApiResponse<array{success:bool,data:Channel}> */
    public function retrieve(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:Channel}> */
        return $this->request('GET', self::path($connection, $channelId), options:$options);
    }
    /** @return ApiResponse<array{success:bool,data:array{status:'DELETED'}|Accepted}> */
    public function delete(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:array{status:'DELETED'}|Accepted}> */
        return $this->request('DELETE', self::path($connection, $channelId), options:$options);
    }
    /** @param MessagesParams $params
     * @return ApiResponse<array{success:bool,data:list<ChannelMessage>}> */
    public function listMessages(string $connection, string $channelId, array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:list<ChannelMessage>}> */
        return $this->request('GET', self::path($connection, $channelId).'/messages', query:$params, options:$options);
    }
    /** @param UpdatesParams $params
     * @return ApiResponse<array{success:bool,data:list<ChannelMessage>}> */
    public function listMessageUpdates(string $connection, string $channelId, array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:list<ChannelMessage>}> */
        return $this->request('GET', self::path($connection, $channelId).'/message-updates', query:$params, options:$options);
    }
    /** @return ApiResponse<Success> */
    public function markMessageViewed(string $connection, string $channelId, string $messageId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/messages/'.self::segment($messageId).'/viewed', options:$options);
    }
    /** @param Reaction $body
     * @return ApiResponse<Success> */
    public function reactToMessage(string $connection, string $channelId, string $messageId, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/messages/'.self::segment($messageId).'/reaction', $body, options:($options ?? new RequestOptions())->withIdempotencyKey());
    }
    /** @return ApiResponse<array{success:bool,data:LiveUpdates|Accepted}> */
    public function subscribeToLiveUpdates(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:LiveUpdates|Accepted}> */
        return $this->request('POST', self::path($connection, $channelId).'/live-updates', options:$options);
    }
    /** @return ApiResponse<Success> */
    public function follow(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/follow', options:$options);
    }
    /** @return ApiResponse<Success> */
    public function unfollow(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/unfollow', options:$options);
    }
    /** @return ApiResponse<Success> */
    public function mute(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/mute', options:$options);
    }
    /** @return ApiResponse<Success> */
    public function unmute(string $connection, string $channelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('POST', self::path($connection, $channelId).'/unmute', options:$options);
    }
    private static function path(string $connection, ?string $channelId = null): string
    {
        return '/messaging/'.self::segment($connection).'/channels'.($channelId === null ? '' : '/'.self::segment($channelId));
    }
}
