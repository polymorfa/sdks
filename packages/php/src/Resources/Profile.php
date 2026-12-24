<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse, Models, RequestOptions, UsernameValidation};

/** @phpstan-import-type Profile from Models as ProfileData
 * @phpstan-import-type OwnUsername from Models
 * @phpstan-import-type UsernameAvailability from Models
 * @phpstan-import-type Success from Models */
final class Profile extends Resource
{
    /**
 * @return ApiResponse<array{success:bool,data:ProfileData}> */
    public function get(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:ProfileData}> */
        return $this->request('GET', $this->path($connection), options:$options);
    }
    /** @param array{name:string} $body
 * @return ApiResponse<Success> */
    public function setName(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/name', $body, options:$options);
    }
    /** @param array{status:string} $body
 * @return ApiResponse<Success> */
    public function setStatus(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/status', $body, options:$options);
    }
    /** @param array{url?:string,base64?:string} $body
 * @return ApiResponse<Success> */
    public function setPicture(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/picture', $body, options:$options);
    }
    /**
 * @return ApiResponse<Success> */
    public function deletePicture(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('DELETE', $this->path($connection).'/picture', options:$options);
    }
    /**
     * The key itself is never returned.
     * @return ApiResponse<array{success:bool,data:OwnUsername}> */
    public function getUsername(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{success:bool,data:OwnUsername}> */
        return $this->request('GET', $this->path($connection).'/username', options:$options);
    }
    /**
     * WhatsApp limits how often a username can change.
     * @param array{username:string} $body
     * @return ApiResponse<Success> */
    public function setUsername(string $connection, array $body, ?RequestOptions $options = null): ApiResponse
    {
        UsernameValidation::username($body);
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/username', $body, options:$options);
    }
    /**
     * WhatsApp removes the username key along with the username.
     * @return ApiResponse<Success> */
    public function deleteUsername(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('DELETE', $this->path($connection).'/username', options:$options);
    }
    /**
     * Ask whether a username is free. This does not reserve it.
     * @return ApiResponse<array{success:bool,data:UsernameAvailability}> */
    public function checkUsername(string $connection, string $username, ?RequestOptions $options = null): ApiResponse
    {
        UsernameValidation::username(['username' => $username]);
        /** @var ApiResponse<array{success:bool,data:UsernameAvailability}> */
        return $this->request('GET', $this->path($connection).'/username/availability', query:['username' => $username], options:$options);
    }
    /**
     * People then need this key to start a chat by username. Store it: the API never returns it.
     * @param array{key:string} $body 4 digits, or 6 uppercase letters and digits.
     * @return ApiResponse<Success> */
    public function setUsernameKey(string $connection, #[\SensitiveParameter] array $body, ?RequestOptions $options = null): ApiResponse
    {
        UsernameValidation::key($body, 'key', 'key');
        /** @var ApiResponse<Success> */
        return $this->request('PUT', $this->path($connection).'/username/key', $body, options:$options);
    }
    /**
     * @return ApiResponse<Success> */
    public function deleteUsernameKey(string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Success> */
        return $this->request('DELETE', $this->path($connection).'/username/key', options:$options);
    }
    private function path(string $connection): string
    {
        return '/messaging/'.self::segment($connection).'/profile';
    }
}
