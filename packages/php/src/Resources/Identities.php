<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse, Models, RequestOptions, UsernameValidation, ValidationException};

/** @phpstan-import-type ResolvedIdentity from Models */
final class Identities extends Resource
{
    /**
     * @param array{phoneNumber:string}|array{id:string}|array{username:string,usernameKey?:string} $params
     *
 * @return ApiResponse<array{success:bool,data:ResolvedIdentity}>
     */
    public function resolve(string $connection, #[\SensitiveParameter] array $params, ?RequestOptions $options = null): ApiResponse
    {
        if (count(array_intersect(array_keys($params), ['phoneNumber','id','username'])) !== 1) {
            throw new ValidationException('Choose one identity selector.', 'invalid_request');
        }
        UsernameValidation::lookup($params);
        /** @var ApiResponse<array{success:bool,data:ResolvedIdentity}> */
        return $this->request('GET', '/messaging/'.self::segment($connection).'/identities/resolve', query:$params, options:$options);
    }
}
