<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse,RequestOptions,TestingModels,ValidationException};

/**
 * Controls for Test Connections, their simulated phones and their simulated Cloud API.
 *
 * @phpstan-import-type Connection from TestingModels
 * @phpstan-import-type HistoryMessage from TestingModels
 * @phpstan-import-type Fixture from TestingModels
 * @phpstan-import-type Trigger from TestingModels
 * @phpstan-import-type TriggerResult from TestingModels
 * @phpstan-import-type AccountModeInput from TestingModels
 * @phpstan-import-type AccountMode from TestingModels
 * @phpstan-import-type Phone from TestingModels
 * @phpstan-import-type Cloud from TestingModels
 * @phpstan-import-type CloudMessagePage from TestingModels
 * @phpstan-import-type CloudMessageParams from TestingModels
 * @phpstan-import-type CloudOutbound from TestingModels
 * @phpstan-import-type CloudOutboundPage from TestingModels
 * @phpstan-import-type CloudOutboundParams from TestingModels
 * @phpstan-import-type CloudInboundInput from TestingModels
 * @phpstan-import-type CloudInbound from TestingModels
 * @phpstan-import-type CloudStatusInput from TestingModels
 * @phpstan-import-type DeliveryOverride from TestingModels
 * @phpstan-import-type DeliveryOverrideInput from TestingModels
 */
final class Testing extends Resource
{
    /** Reads the Testing calls that a Test Connection accepts.
     * @return ApiResponse<Connection> */
    public function getConnection(string $projectId, string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Connection> */
        return $this->call('GET', self::connection($projectId, $connection), null, $options);
    }
    /** @return ApiResponse<Phone> */
    public function getPhone(string $projectId, string $connection, ?RequestOptions $options = null): ApiResponse
    {
        $this->server();
        /** @var ApiResponse<Phone> */
        return \Polymorfa\ExistingContract::bare($this->transport, 'GET', self::connection($projectId, $connection, '/phone'), null, $options, 'testingPhone');
    }
    /** Sends a message from the simulated phone to another Test Connection in the project.
     * @param array{to:string,text:string} $input
     * @return ApiResponse<array{connection:string,to:string,messageId:?string}> */
    public function sendPhoneMessage(string $projectId, string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        $this->server();
        /** @var ApiResponse<array{connection:string,to:string,messageId:?string}> */
        return \Polymorfa\ExistingContract::bare($this->transport, 'POST', self::connection($projectId, $connection, '/phone/messages'), $input, $options, 'testingSend', 202);
    }
    /** @return ApiResponse<array{connection:string,deviceId:int,unlinked:true}> */
    public function unlinkPhoneDevice(string $projectId, string $connection, int $deviceId, ?RequestOptions $options = null): ApiResponse
    {
        $this->server();
        if ($deviceId < 1 || $deviceId > 99) {
            throw new ValidationException('deviceId must be a companion device ID from 1 to 99.');
        }
        /** @var ApiResponse<array{connection:string,deviceId:int,unlinked:true}> */
        return \Polymorfa\ExistingContract::bare($this->transport, 'POST', self::connection($projectId, $connection, '/phone/devices/'.$deviceId.'/unlink'), null, $options, 'testingUnlink');
    }
    /** @param AccountModeInput $input
     * @return ApiResponse<AccountMode> */
    public function setAccountMode(string $projectId, string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        $this->server();
        \Polymorfa\CampaignContractValidation::text($connection, 'connection', 1, 256);
        \Polymorfa\CampaignContractValidation::fields($input, ['accountType', 'primaryPlatform'], ['accountType']);
        \Polymorfa\BusinessAccountMode::fields($input, true);
        /** @var ApiResponse<AccountMode> */
        return \Polymorfa\ExistingContract::bare($this->transport, 'PUT', self::connection($projectId, $connection, '/phone/account-mode'), $input, $options, 'testingAccountMode');
    }
    /** Reads the simulated Cloud API side of a Test Connection.
     * @return ApiResponse<Cloud> */
    public function getCloud(string $projectId, string $connection, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Cloud> */
        return $this->call('GET', self::connection($projectId, $connection, '/cloud'), null, $options);
    }
    /** Lists messages in both directions. Pass `nextCursor` as `after` for the next page.
     * @param CloudMessageParams $params
     * @return ApiResponse<CloudMessagePage> */
    public function listCloudMessages(string $projectId, string $connection, array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<CloudMessagePage> */
        return $this->call('GET', self::connection($projectId, $connection, '/cloud/messages'), null, $options, $params);
    }
    /** @param CloudOutboundParams $params
     * @return ApiResponse<CloudOutboundPage> */
    public function listCloudOutbound(string $projectId, string $connection, array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<CloudOutboundPage> */
        return $this->call('GET', self::connection($projectId, $connection, '/cloud/outbound'), null, $options, $params);
    }
    /** @return ApiResponse<CloudOutbound> */
    public function getCloudOutbound(string $projectId, string $connection, string $messageId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<CloudOutbound> */
        return $this->call('GET', self::connection($projectId, $connection, '/cloud/outbound/'.self::segment($messageId)), null, $options);
    }
    /** @param CloudStatusInput $input
     * @return ApiResponse<CloudOutbound> */
    public function setCloudOutboundStatus(string $projectId, string $connection, string $messageId, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<CloudOutbound> */
        return $this->call('POST', self::connection($projectId, $connection, '/cloud/outbound/'.self::segment($messageId).'/status'), $input, $options);
    }
    /** Sends a message from a simulated customer.
     * @param CloudInboundInput $input
     * @return ApiResponse<CloudInbound> */
    public function sendCloudInbound(string $projectId, string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<CloudInbound> */
        return $this->call('POST', self::connection($projectId, $connection, '/cloud/inbound'), $input, $options);
    }
    /** Holds or fails the next messages to one recipient.
     * @param DeliveryOverrideInput $input
     * @return ApiResponse<DeliveryOverride> */
    public function createCloudDeliveryOverride(string $projectId, string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<DeliveryOverride> */
        return $this->call('POST', self::connection($projectId, $connection, '/cloud/delivery-overrides'), $input, $options);
    }
    /** @return ApiResponse<null> */
    public function deleteCloudDeliveryOverride(string $projectId, string $connection, string $overrideId, ?RequestOptions $options = null): ApiResponse
    {
        $this->server();
        $response = $this->transport->request('DELETE', self::connection($projectId, $connection, '/cloud/delivery-overrides/'.self::segment($overrideId)), options:$options);
        return new ApiResponse(null, $response->metadata);
    }
    /** @param Trigger $input
     * @return ApiResponse<TriggerResult> */
    public function triggerEvent(string $projectId, string $connection, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<TriggerResult> */
        return $this->call('POST', self::connection($projectId, $connection, '/events'), $input, $options);
    }
    /** @return ApiResponse<array{fixtures:list<array{name:Fixture,description:string,overrides:list<string>}>}> */
    public function listEventFixtures(string $projectId, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{fixtures:list<array{name:Fixture,description:string,overrides:list<string>}>}> */
        return $this->call('GET', self::project($projectId).'/scenarios/event-fixtures', null, $options);
    }
    /** @param array{messages:list<HistoryMessage>} $input
     * @return ApiResponse<array{fixtureId:string}> */
    public function createHistoryFixture(string $projectId, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{fixtureId:string}> */
        return $this->call('POST', self::project($projectId).'/scenarios/history-fixtures', $input, $options);
    }
    /** @param array<string,mixed>|null $body
     * @param array<string,mixed> $query
     * @return ApiResponse<array<string,mixed>> */
    private function call(string $method, string $path, ?array $body, ?RequestOptions $options, array $query = []): ApiResponse
    {
        $this->server();
        return $this->request($method, $path, $body, $query, $options);
    }
    private static function project(string $projectId): string
    {
        return '/messaging/testing/projects/'.self::segment($projectId);
    }
    private static function connection(string $projectId, string $connection, string $suffix = ''): string
    {
        return self::project($projectId).'/connections/'.self::segment($connection).$suffix;
    }
}
