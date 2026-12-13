<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse,RequestOptions,StickerModels};

/**
 * Recent and favorite stickers of a linked-device Connection.
 *
 * @phpstan-import-type ListParams from StickerModels
 * @phpstan-import-type Page from StickerModels
 * @phpstan-import-type FavoriteInput from StickerModels
 * @phpstan-import-type RemoveInput from StickerModels
 * @phpstan-import-type Change from StickerModels
 * @phpstan-import-type Request from StickerModels as StickerRequest
 */
final class Stickers extends Resource
{
    /** Lists stored stickers, recent ones by default. The Connection needs HMS.
     * @param ListParams $params
     * @return ApiResponse<Page> */
    public function list(string $connection, array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Page> */
        return $this->request('GET', self::path($connection), query:$params, options:$options);
    }
    /** Adds or removes a favorite. Adding one needs its media descriptor.
     * @param FavoriteInput $input
     * @return ApiResponse<Change> */
    public function setFavorite(string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Change> */
        return $this->request('PUT', self::path($connection).'/favorite', $input, options:$options);
    }
    /** Send the `lastStickerSentTs` returned with the sticker.
     * @param RemoveInput $input
     * @return ApiResponse<Change> */
    public function removeRecent(string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Change> */
        return $this->request('POST', self::path($connection).'/recents/remove', $input, options:$options);
    }
    /** Asks the phone to upload up to 100 stickers again. Results arrive as `sticker.update` events.
     * @param list<string> $fileSha256s
     * @return ApiResponse<StickerRequest> */
    public function requestReupload(string $connection, array $fileSha256s, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<StickerRequest> */
        return $this->request('POST', self::path($connection).'/reuploads', ['fileSha256s' => $fileSha256s], options:$options);
    }
    /** Asks the phone for its recent stickers. They arrive with `history.sync`.
     * @return ApiResponse<StickerRequest> */
    public function requestRecents(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<StickerRequest> */
        return $this->request('POST', self::path($connection).'/recents/bootstrap', options:$options);
    }
    private static function path(string $connection): string
    {
        return '/messaging/'.self::segment($connection).'/stickers';
    }
}
