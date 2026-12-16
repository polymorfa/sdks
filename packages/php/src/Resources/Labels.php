<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse, Models, RequestOptions};

/** @phpstan-import-type Label from Models
 * @phpstan-import-type LabelCollection from Models
 * @phpstan-import-type Success from Models */
final class Labels extends Resource
{
    /**
 * @return ($includeObservation is true ? ApiResponse<array{success:bool,data:LabelCollection}> : ApiResponse<array{success:bool,data:list<Label>}>) */
    public function list(string $connection, ?bool $includeObservation = null, ?RequestOptions $options = null): ApiResponse
    {
        $response = $this->request('GET', $this->path($connection), query:['includeObservation' => $includeObservation], options:$options);
        if ($includeObservation === true) {
            /** @var ApiResponse<array{success:bool,data:LabelCollection}> */
            return $response;
        }
        /** @var ApiResponse<array{success:bool,data:list<Label>}> */
        return $response;
    }
    /** @param array{name:string,color?:int} $body
 * @return ApiResponse<array{success:bool,data:Label}> */
    public function create(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:Label}> */
        return $this->request('POST', $this->path($connection), $body, options:$options);
    }
    /** @param array{name:string,color?:int}|array{name?:string,color:int} $body
 * @return ApiResponse<Success> */
    public function update(string $connection, string $labelId, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/'.self::segment($labelId), $body, options:$options);
    }
    /**
 * @return ApiResponse<Success> */
    public function delete(string $connection, string $labelId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('DELETE', $this->path($connection).'/'.self::segment($labelId), options:$options);
    }
    /**
 * @return ($includeObservation is true ? ApiResponse<array{success:bool,data:LabelCollection}> : ApiResponse<array{success:bool,data:list<Label>}>) */
    public function listForChat(string $connection, string $chatId, ?bool $includeObservation = null, ?RequestOptions $options = null): ApiResponse
    {
        $response = $this->request('GET', $this->path($connection).'/chats/'.self::segment($chatId), query:['includeObservation' => $includeObservation], options:$options);
        if ($includeObservation === true) {
            /** @var ApiResponse<array{success:bool,data:LabelCollection}> */
            return $response;
        }
        /** @var ApiResponse<array{success:bool,data:list<Label>}> */
        return $response;
    }
    /** @param list<string> $labels
 * @return ApiResponse<Success> */
    public function replaceForChat(string $connection, string $chatId, array $labels, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/chats/'.self::segment($chatId), ['labels' => $labels], options:$options);
    }
    private function path(string $connection): string
    {
        return '/messaging/'.self::segment($connection).'/labels';
    }
}
